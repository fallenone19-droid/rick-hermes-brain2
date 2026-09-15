import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runMigrations, closeDb } from "../lib/db.js";
import { approveBound } from "../lib/approvals.js";
import { evaluateApproveGate, stageFlagsForApprove } from "../lib/gates.js";

describe("approvals", () => {
  it("refuses unbound, money-gated, and replayed APPROVE", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-appr-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    process.env.RICK_ROOT = dir;
    closeDb();
    runMigrations();

    const unbound = evaluateApproveGate({ boundStageId: "", boundTaskId: "" });
    assert.equal(unbound.ok, false);
    assert.equal(unbound.reason, "UNBOUND_APPROVE");

    const money = evaluateApproveGate({
      boundStageId: "books-stage8",
      stage: { id: "books-stage8", moneyGate: true },
    });
    assert.equal(money.ok, false);
    assert.equal(money.reason, "MONEY_GATE");

    const first = approveBound({
      boundStageId: "rick-control-center-stage1",
      boundApprovalId: "appr_test_once",
      actor: "test",
    });
    assert.equal(first.ok, true);
    assert.equal(first.consumed, true);
    assert.equal(first.receipt.requested, 1);
    assert.equal(first.receipt.attempted, 1);
    assert.equal(first.receipt.verified, 1);

    const replay = approveBound({
      boundStageId: "rick-control-center-stage1",
      boundApprovalId: "appr_test_once",
      actor: "test",
    });
    assert.equal(replay.ok, false);
    assert.equal(replay.reason, "ALREADY_CONSUMED");
    closeDb();
  });

  it("loads moneyGate from canonical roadmap instead of hardcoding false", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-appr-map-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    process.env.RICK_ROOT = dir;
    closeDb();
    runMigrations();
    mkdirSync(path.join(dir, ".hermes/development"), { recursive: true });
    writeFileSync(
      path.join(dir, ".hermes/development/RICK_BUILD_ROADMAP.json"),
      JSON.stringify({
        stages: [{ id: "books-stage8", moneyGate: true, hardwareGate: false }],
      }),
      "utf8",
    );
    const flags = stageFlagsForApprove("books-stage8", {
      moneyGate: false,
      hardwareGate: false,
    });
    assert.equal(flags.moneyGate, true);
    const blocked = approveBound({
      boundStageId: "books-stage8",
      boundApprovalId: "appr_money",
      actor: "test",
      stage: flags,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, "MONEY_GATE");
    closeDb();
  });
});
