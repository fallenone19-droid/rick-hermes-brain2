/**
 * Read-only facade for reporting / Control Center observational hooks.
 * Never mutates durable stores. Never opens BOG / Decision D.
 */
import { d4LetterLockStamp } from "./letter-lock";
import { listDescriptors } from "./descriptors";
import { inventoryStore } from "./inventory";

export function getTenantDataMigrationStatusReadonly() {
  const locks = d4LetterLockStamp();
  const inv = inventoryStore();
  const phase =
    locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN === "APPROVED"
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
    note: "observational only — dry-run/inventory/plan/schema/hermes-partition/ledger-design; no execution",
  });
}
