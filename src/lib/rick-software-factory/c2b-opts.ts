/**
 * Shared TI-C2B durable-tenant opts for software-factory store + events.
 * Keeps NEW writes on the same binding (no store/events drift).
 */
import type { C2bHermesWriteOpts } from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";

let activeOpts: C2bHermesWriteOpts = { allowLegacyUnbound: true };

export function setFactoryDurableTenantOpts(opts: C2bHermesWriteOpts): void {
  activeOpts = opts;
}

export function getFactoryDurableTenantOpts(): C2bHermesWriteOpts {
  return activeOpts;
}

export function resetFactoryDurableTenantOpts(): void {
  activeOpts = { allowLegacyUnbound: true };
}
