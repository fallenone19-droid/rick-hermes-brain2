/**
 * Read-only facade for reporting / Control Center observational hooks.
 * Never mutates durable stores. Never opens BOG / Decision D.
 */
import { d2LetterLockStamp } from "./letter-lock";
import { listDescriptors } from "./descriptors";
import { inventoryStore } from "./inventory";

export function getTenantDataMigrationStatusReadonly() {
  const locks = d2LetterLockStamp();
  const inv = inventoryStore();
  return Object.freeze({
    module: "rick-tenant-data-migration",
    phase: locks.TI_D2_APP_DB_SCHEMA_DESIGN === "APPROVED" ? "TI-D2" : "TI-D1",
    locks,
    descriptorCount: listDescriptors().length,
    inventoryReceiptId: inv.receiptId,
    mutationAllowed: false as const,
    realDurableMutation: "NO" as const,
    note: "observational only — dry-run/inventory/plan/schema-design; no execution",
  });
}
