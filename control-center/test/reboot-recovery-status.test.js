import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  UPDATE_APPROVAL_KIND,
  UPDATE_PROPOSAL_ID,
  UPDATE_REQUESTED_ACTION,
  activeHoursFromQuietHours,
  buildRecoveryStatus,
  buildWindowsUpdateActiveHoursProposal,
  discordGatewayUp,
  evaluateRebootRecovery,
  planWindowsUpdateActiveHoursApply,
  readRebootRecoveryStatus,
  rickGatewayUp,
} from "../lib/reboot-recovery.js";

describe("reboot recovery decision", () => {
  it("recovers only when Rick, keepalive, gate poll, and Discord are up", () => {
    const yes = evaluateRebootRecovery({
      rick: "UP",
      keepalive: "UP",
      gatePoll: "UP",
      discord: "UP",
    });
    assert.equal(yes.label, "YES");
    assert.equal(yes.recovered, true);
    for (const missing of ["rick", "keepalive", "gatePoll", "discord"]) {
      const components = { rick: "UP", keepalive: "UP", gatePoll: "UP", discord: "UP" };
      components[missing] = "DOWN";
      const no = evaluateRebootRecovery(components);
      assert.equal(no.label, "NO", missing);
      assert.equal(no.recovered, false);
    }
  });

  it("does not trust a recovered flag when a component is down", () => {
    const status = buildRecoveryStatus({
      bootAt: "2026-10-11T01:00:00Z",
      recoveredAt: "2026-10-11T01:02:00Z",
      components: { rick: "UP", keepalive: "UP", gatePoll: "UP", discord: "DOWN" },
    });
    assert.equal(status.recovered, false);
    assert.equal(status.label, "NO");
    assert.equal(status.updateActiveHours.applied, false);
    assert.equal(status.updateActiveHours.updateSettingsChanged, false);
  });

  it("reads gateway text without treating a healthy gateway as Discord", () => {
    assert.equal(rickGatewayUp("Gateway: running"), true);
    assert.equal(discordGatewayUp("Gateway: running"), false);
    assert.equal(
      discordGatewayUp("Gateway: running\nDiscord: connected"),
      true,
    );
    assert.equal(
      discordGatewayUp("Gateway: healthy\nDiscord: disconnected"),
      false,
    );
    assert.equal(discordGatewayUp(""), false);
  });
});

describe("Windows Update active hours proposal", () => {
  it("places restarts in quiet hours and does not apply the change", () => {
    const hours = activeHoursFromQuietHours();
    assert.equal(hours.quietHours.startHour, 22);
    assert.equal(hours.quietHours.endHour, 7);
    assert.equal(hours.startHour, 7);
    assert.equal(hours.endHour, 22);
    assert.equal(hours.spanHours, 15);
    assert.equal(hours.withinWindowsLimit, true);
    assert.equal(hours.timezone, "America/Indianapolis");
    const proposal = buildWindowsUpdateActiveHoursProposal();
    assert.equal(proposal.proposalId, UPDATE_PROPOSAL_ID);
    assert.equal(proposal.verdict, "REQUIRES_GATE");
    assert.equal(proposal.policyKind, "MICHAEL_PC_SYSTEM");
    assert.equal(proposal.applied, false);
    assert.equal(proposal.updateSettingsChanged, false);
    assert.equal(proposal.requestedAction, UPDATE_REQUESTED_ACTION);
  });

  it("refuses to apply until Michael approves this proposal", () => {
    assert.equal(planWindowsUpdateActiveHoursApply(null).allowed, false);
    assert.equal(
      planWindowsUpdateActiveHoursApply({
        kind: UPDATE_APPROVAL_KIND,
        proposalId: "other",
        decision: "APPROVED",
        approvedBy: "michael",
      }).allowed,
      false,
    );
    assert.equal(
      planWindowsUpdateActiveHoursApply({
        kind: UPDATE_APPROVAL_KIND,
        proposalId: UPDATE_PROPOSAL_ID,
        decision: "DENIED",
        approvedBy: "michael",
      }).allowed,
      false,
    );
    assert.equal(
      planWindowsUpdateActiveHoursApply({
        kind: UPDATE_APPROVAL_KIND,
        proposalId: UPDATE_PROPOSAL_ID,
        decision: "APPROVED",
        approvedBy: "someone-else",
      }).allowed,
      false,
    );
    const allowed = planWindowsUpdateActiveHoursApply({
      kind: UPDATE_APPROVAL_KIND,
      proposalId: UPDATE_PROPOSAL_ID,
      decision: "APPROVED",
      approvedBy: "Michael",
    });
    assert.equal(allowed.allowed, true);
    assert.equal(allowed.updateSettingsChanged, false);
    assert.equal(allowed.applied, false);
  });
});

describe("Health reboot status file", () => {
  it("shows YES or NO from components and ignores secret fields", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reboot-status-"));
    fs.writeFileSync(
      path.join(dir, "LAST_REBOOT.json"),
      JSON.stringify({
        kind: "rick.survive_reboots.v1",
        recovered: true,
        bootAt: "2026-10-11T01:00:00Z",
        recoveredAt: "2026-10-11T01:03:00Z",
        components: { rick: "UP", keepalive: "UP", gatePoll: "UP", discord: "UP" },
        discordBotToken: "sk-should-not-render",
        updateActiveHours: {
          proposalId: UPDATE_PROPOSAL_ID,
          applied: false,
          activeHoursStart: 7,
          activeHoursEnd: 22,
          timezone: "America/Indianapolis",
        },
      }),
    );
    const status = readRebootRecoveryStatus(dir);
    assert.equal(status.label, "YES");
    assert.equal(status.updateApplied, false);
    assert.match(status.updateLabel, /not applied/);
    assert.match(status.updateLabel, /07:00-22:00/);
    assert.equal(JSON.stringify(status).includes("sk-should-not-render"), false);
    assert.equal(Object.hasOwn(status, "discordBotToken"), false);
  });

  it("shows APPLIED only for this proposal's approved hours", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reboot-applied-"));
    fs.writeFileSync(
      path.join(dir, "UPDATE_ACTIVE_HOURS_STATE.json"),
      JSON.stringify({
        kind: "rick.windows_update_active_hours_state.v1",
        proposalId: UPDATE_PROPOSAL_ID,
        applied: true,
        activeHoursStart: 7,
        activeHoursEnd: 22,
        timezone: "America/Indianapolis",
      }),
    );
    const applied = readRebootRecoveryStatus(dir);
    assert.equal(applied.label, "NO");
    assert.equal(applied.updateApplied, true);
    assert.match(applied.updateLabel, /^APPLIED /);

    fs.writeFileSync(
      path.join(dir, "UPDATE_ACTIVE_HOURS_STATE.json"),
      JSON.stringify({
        kind: "rick.windows_update_active_hours_state.v1",
        proposalId: UPDATE_PROPOSAL_ID,
        applied: true,
        activeHoursStart: 8,
        activeHoursEnd: 17,
        timezone: "America/Indianapolis",
      }),
    );
    const wrongHours = readRebootRecoveryStatus(dir);
    assert.equal(wrongHours.updateApplied, false);
    assert.match(wrongHours.updateLabel, /not applied/);
  });

  it("shows NO when nothing has been recorded", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reboot-empty-"));
    const status = readRebootRecoveryStatus(dir);
    assert.equal(status.label, "NO");
    assert.equal(status.componentsLabel, "no reboot recorded");
    assert.match(status.updateLabel, /PROPOSED/);
    assert.match(status.updateLabel, /not applied/);
  });
});
