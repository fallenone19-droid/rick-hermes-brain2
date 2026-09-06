/**
 * Phase 1 vault retrieval smoke — no model required.
 * Run: npx tsx scripts/phase1-retrieval-smoke.ts
 */
import { listVault, readVaultNote, resolveVaultRoot } from "../src/lib/rick-core/obsidian";

type Case = {
  name: string;
  path: string;
  mustMatch: RegExp;
};

const CASES: Case[] = [
  {
    name: "active phase",
    path: "RICK/Core/ACTIVE-PHASE.md",
    mustMatch: /PHASE 0/i,
  },
  {
    name: "current objective",
    path: "RICK/Core/Current-Objective.md",
    mustMatch: /locked plan/i,
  },
  {
    name: "user preferences",
    path: "RICK/User/Preferences.md",
    mustMatch: /STRAY|approval/i,
  },
  {
    name: "authority registry",
    path: "RICK/Core/Authority-Registry.md",
    mustMatch: /L3/i,
  },
  {
    name: "vault sync contract",
    path: "RICK/Core/VAULT-SYNC.md",
    mustMatch: /Cloud Rick|shared/i,
  },
];

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 1 retrieval smoke ===\n");
  console.log(`vault_root=${resolveVaultRoot()}\n`);

  const top = await listVault("");
  assert(top.some((x) => x.replace(/\/$/, "") === "RICK"), "top-level RICK/");
  assert(top.some((x) => x.replace(/\/$/, "") === "BOOKS"), "top-level BOOKS/");

  const core = await listVault("RICK/Core");
  assert(core.some((x) => x.includes("ACTIVE-PHASE")), "Core has ACTIVE-PHASE");

  for (const c of CASES) {
    const body = await readVaultNote(c.path);
    assert(c.mustMatch.test(body), `retrieve ${c.name} (${c.path})`);
  }

  // Write policy reminder check via Authority note
  const auth = await readVaultNote("RICK/Core/Authority-Registry.md");
  assert(/denied until Michael approves/i.test(auth), "vault write gated in Authority");

  console.log("\n=== Phase 1 retrieval smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
