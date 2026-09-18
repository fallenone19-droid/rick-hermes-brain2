/**
 * Recovery receipts — bind recoveryId, sourceHash, target, outcome.
 * Never claim LIVE_RECOVERY_VERIFIED.
 */
import { createHash } from "node:crypto";
import type {
  FixtureLabel,
  RecoveryReceipt,
  RecoveryRecord,
  RecoveryStatus,
  RecoveryTargetKind,
} from "./types";

export function buildReceipt(opts: {
  recoveryId: string;
  sourceHash: string;
  targetKind: RecoveryTargetKind;
  targetPath: string;
  outcome: string;
  status: RecoveryStatus;
  fixtureLabels?: FixtureLabel[];
}): RecoveryReceipt {
  const createdAt = new Date().toISOString();
  const receiptId =
    "rrcpt_" +
    createHash("sha256")
      .update(
        opts.recoveryId +
          opts.sourceHash +
          opts.targetKind +
          opts.targetPath +
          opts.outcome +
          createdAt,
      )
      .digest("hex")
      .slice(0, 12);

  return {
    receiptId,
    recoveryId: opts.recoveryId,
    sourceHash: opts.sourceHash,
    targetKind: opts.targetKind,
    targetPath: opts.targetPath,
    outcome: opts.outcome,
    status: opts.status,
    createdAt,
    liveRecoveryVerified: false,
    fixtureLabels: opts.fixtureLabels,
  };
}

export function receiptFromRecord(record: RecoveryRecord): RecoveryReceipt {
  return buildReceipt({
    recoveryId: record.recoveryId,
    sourceHash: record.sourceHash,
    targetKind: record.target.kind,
    targetPath: record.target.path,
    outcome: record.outcome ?? record.status,
    status: record.status,
    fixtureLabels: record.fixtureLabels,
  });
}

export function receiptBindsRequiredFields(receipt: RecoveryReceipt): boolean {
  return Boolean(
    receipt.receiptId &&
      receipt.recoveryId &&
      receipt.sourceHash &&
      receipt.targetKind &&
      receipt.targetPath &&
      receipt.outcome &&
      receipt.status &&
      receipt.createdAt &&
      receipt.liveRecoveryVerified === false,
  );
}

export function receiptClaimsLiveRecovery(_receipt?: RecoveryReceipt): false {
  void _receipt;
  return false;
}
