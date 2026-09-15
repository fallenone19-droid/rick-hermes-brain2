import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runMigrations, closeDb } from "../lib/db.js";
import { approveBound } from "../lib/approvals.js";
import { evaluateApproveGate } from "../lib/gates.js";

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
});
