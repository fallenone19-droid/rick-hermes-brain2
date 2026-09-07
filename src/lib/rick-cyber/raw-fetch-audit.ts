/**
 * Inventory of direct network / fetch call sites for Stage 3 audit.
 */

export type FetchInventoryItem = {
  location: string;
  kind: "fetch" | "child_process" | "other";
  classification: "SAFE" | "NEEDS_MIGRATION" | "BLOCKING";
  notes: string;
};

/** Static inventory — kept in sync by Stage 3 audit script greps. */
export const RAW_FETCH_INVENTORY: FetchInventoryItem[] = [
  {
    location: "src/lib/agent.ts — fetch(chat/completions)",
    kind: "fetch",
    classification: "NEEDS_MIGRATION",
    notes: "Ollama/OpenAI-compatible path; should remain destination-validated via ollama-policy",
  },
  {
    location: "src/lib/ollama.ts — fetch(/models)",
    kind: "fetch",
    classification: "SAFE",
    notes: "Uses assertOllamaDestinationAllowed / local base URL validation",
  },
  {
    location: "src/components/brain-cockpit.tsx — same-origin /api/*",
    kind: "fetch",
    classification: "SAFE",
    notes: "Browser same-origin to Rick API (loopback-bound server)",
  },
  {
    location: "src/components/command-dashboard.tsx — /api/command",
    kind: "fetch",
    classification: "SAFE",
    notes: "Same-origin admin UI surface",
  },
  {
    location: "src/lib/rick-cyber/ports.ts — execFile(ss)",
    kind: "child_process",
    classification: "SAFE",
    notes: "Read-only host inspect; fixed argv",
  },
  {
    location: "src/lib/rick-cyber/host-env.ts — execFile(command -v)",
    kind: "child_process",
    classification: "SAFE",
    notes: "Read-only tooling detect",
  },
  {
    location: "src/lib/rick-cyber/firewall-enforce.ts — execFile(command -v)",
    kind: "child_process",
    classification: "SAFE",
    notes: "Read-only firewall backend detect",
  },
];

export function summarizeFetchInventory(): {
  safe: number;
  needsMigration: number;
  blocking: number;
  items: FetchInventoryItem[];
} {
  return {
    safe: RAW_FETCH_INVENTORY.filter((i) => i.classification === "SAFE").length,
    needsMigration: RAW_FETCH_INVENTORY.filter((i) => i.classification === "NEEDS_MIGRATION")
      .length,
    blocking: RAW_FETCH_INVENTORY.filter((i) => i.classification === "BLOCKING").length,
    items: RAW_FETCH_INVENTORY,
  };
}
