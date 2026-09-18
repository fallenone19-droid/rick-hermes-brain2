/**
 * Read-only facade for reporting / Control Center observational hooks.
 * Never mutates durable stores. Never opens BOG / Decision D.
 */
import { d6aLetterLockStamp } from "./letter-lock";
import { listDescriptors } from "./descriptors";
import { inventoryStore } from "./inventory";

export function getTenantDataMigrationStatusReadonly() {
  const locks = d6aLetterLockStamp();
  const inv = inventoryStore();
  const phase =
    locks.TI_D6A_BACKUP_MARKERS === "APPROVED"
      ? "TI-D6A"
      : locks.TI_D5_HISTORICAL_RECONCILIATION === "APPROVED"
        ? "TI-D5"
        : locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN === "APPROVED"
          ? "TI-D4"
          : locks.TI_D3_HERMES_PARTITION_DESIGN === "APPROVED"
            ? "TI-D3"
            : locks.TI_D2_APP_DB_SCHEMA_DESIGN === "APPROVED"
              ? "TI-D2"
              : "TI-D1";
  return Object.freeze({
    module: "rick-tenant-data-migration",
    phase,
    locks,
    descriptorCount: listDescriptors().length,
    inventoryReceiptId: inv.receiptId,
    mutationAllowed: false as const,
    realDurableMutation: "NO" as const,
    note: "observational only — D6A backup/markers authorized; D6B–E execution locked; no schema/hermes/ledger/historical mutation",
  });
}
