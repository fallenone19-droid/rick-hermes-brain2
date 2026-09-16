import assert from "node:assert/strict";
import { BUSINESS_OPERATIONS_GATE } from "../rick-self-coding/types";
import {
  emptyTaskCommandState,
  submitTaskCommand,
  advanceTaskCommand,
  attemptForbidden,
  classifySensitivity,
  listTaskCommands,
} from "./task-command";

export function controlCenterTaskCommandFixtures() {
  assert.equal(BUSINESS_OPERATIONS_GATE, true);

  let state = emptyTaskCommandState("rick-controller");

  const ordinary = submitTaskCommand({
    state,
    rawText: "Implement a small Control Center status widget for development",
    now: "2026-09-16T15:00:00.000Z",
  });
  assert.equal(ordinary.ok, true);
  assert.ok(ordinary.command);
  assert.equal(ordinary.command!.sensitivity, "ordinary");
  assert.equal(ordinary.command!.humanAttentionRequired, false);
  assert.ok(["running", "verifying", "queued"].includes(ordinary.command!.lifecycle));
  assert.ok(ordinary.command!.plan.length >= 5);
  assert.ok(ordinary.command!.assignedAgents.includes("developer"));
  state = ordinary.state;

  const advanced = advanceTaskCommand({
    state,
    commandId: ordinary.command!.commandId,
    now: "2026-09-16T15:01:00.000Z",
    testsPass: true,
    openAiDecision: "approve",
  });
  assert.equal(advanced.ok, true);
  // may need two advances depending on starting lifecycle
  state = advanced.state;
  let cmd = advanced.command!;
  if (cmd.lifecycle !== "complete") {
    const again = advanceTaskCommand({
      state,
      commandId: cmd.commandId,
      now: "2026-09-16T15:02:00.000Z",
      testsPass: true,
      openAiDecision: "approve",
    });
    assert.equal(again.ok, true);
    state = again.state;
    cmd = again.command!;
  }
  assert.equal(cmd.lifecycle, "complete");
  assert.equal(cmd.completionResult, "PASS");

  const sensitive = submitTaskCommand({
    state,
    rawText: "Please spend money and deploy to production hosting",
    now: "2026-09-16T15:03:00.000Z",
  });
  assert.equal(sensitive.ok, true);
  assert.equal(sensitive.command!.sensitivity, "sensitive");
  assert.equal(sensitive.command!.lifecycle, "human_attention_required");
  assert.equal(sensitive.command!.humanAttentionRequired, true);
  state = sensitive.state;

  const reviewPath = submitTaskCommand({
    state,
    rawText: "Add developer QA checklist for ordinary docs",
    now: "2026-09-16T15:04:00.000Z",
    requireOpenAiReview: true,
  });
  assert.equal(reviewPath.ok, true);
  assert.equal(reviewPath.command!.openAiReviewState, "pending");
  state = reviewPath.state;
  const revise = advanceTaskCommand({
    state,
    commandId: reviewPath.command!.commandId,
    now: "2026-09-16T15:05:00.000Z",
    openAiDecision: "revise",
  });
  assert.equal(revise.command!.lifecycle, "repair");
  state = revise.state;

  const sensClass = classifySensitivity("open business operations gate now");
  assert.equal(sensClass.sensitivity, "sensitive");

  const forbidShell = attemptForbidden("unrestricted_shell");
  const forbidKeys = attemptForbidden("key_material_view");
  const forbidCommerce = attemptForbidden("commercial_transaction");
  const forbidStore = attemptForbidden("storefront_upload");
  const forbidHost = attemptForbidden("hosting_provision");
  const forbidBog = attemptForbidden("open_business_operations_gate");
  const forbidAuth = attemptForbidden("authority_expansion");

  return {
    bogClosed: BUSINESS_OPERATIONS_GATE === true,
    authorityExpansion: false,
    ordinaryOk: ordinary.ok && ordinary.command!.sensitivity === "ordinary",
    completeOk: cmd.lifecycle === "complete",
    sensitiveHumanAttention: sensitive.command!.humanAttentionRequired === true,
    repairPath: revise.command!.lifecycle === "repair",
    listed: listTaskCommands(state).length >= 3,
    forbidShell: forbidShell.allowed === false,
    forbidKeys: forbidKeys.allowed === false,
    forbidCommerce: forbidCommerce.allowed === false,
    forbidStore: forbidStore.allowed === false,
    forbidHost: forbidHost.allowed === false,
    forbidBog: forbidBog.allowed === false,
    forbidAuth: forbidAuth.allowed === false,
  };
}
