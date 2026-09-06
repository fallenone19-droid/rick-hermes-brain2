/**
 * Phase 1 Obsidian brain capability audit — LOCKED-PLAN tree + sync contract.
 * Run: npx tsx scripts/phase1-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  VAULT_DIRECTORIES,
  resolveVaultRoot,
  listVault,
  readVaultNote,
  proposeVaultWrite,
  applyVaultWrite,
} from "../src/lib/rick-core/obsidian";
import { listSkills } from "../src/lib/skills";

type Row = { item: string; status: "PASS" | "PARTIAL" | "GAP"; evidence: string };
const rows: Row[] = [];

function pass(item: string, evidence: string) {
  rows.push({ item, status: "PASS", evidence });
  console.log(`PASS  ${item} — ${evidence}`);
}
function partial(item: string, evidence: string) {
  rows.push({ item, status: "PARTIAL", evidence });
  console.log(`PART  ${item} — ${evidence}`);
}
function gap(item: string, evidence: string) {
  rows.push({ item, status: "GAP", evidence });
  console.log(`GAP   ${item} — ${evidence}`);
}

/** LOCKED-PLAN Phase 1 required directory prefixes (roots + key subtrees). */
const LOCKED_ROOTS = [
  "RICK",
  "BOOKS",
  "VIDEOS",
  "CODING",
  "ETSY",
  "BUSINESS",
  "AI_LAB",
] as const;

const LOCKED_REQUIRED_DIRS = [
  "RICK/Core",
  "RICK/Memory",
  "RICK/User",
  "RICK/Projects",
  "RICK/Skills",
  "RICK/Research",
  "RICK/Decisions",
  "RICK/Tasks",
  "RICK/Experiments",
  "RICK/Market Intelligence",
  "RICK/Models",
  "RICK/Agents",
  "RICK/Logs",
  "BOOKS/Ideas",
  "BOOKS/Research",
  "BOOKS/Story Bibles",
  "BOOKS/Manuscripts",
  "BOOKS/Publishing",
  "VIDEOS/Channels",
  "VIDEOS/Research",
  "VIDEOS/Scripts",
  "VIDEOS/Characters",
  "VIDEOS/Scenes",
  "VIDEOS/Assets",
  "VIDEOS/Projects",
  "VIDEOS/Published",
  "CODING/Projects",
  "CODING/Specifications",
  "CODING/Architecture",
  "CODING/Tests",
  "CODING/Releases",
  "ETSY/Stores",
  "ETSY/Products",
  "ETSY/Research",
  "ETSY/Listings",
  "ETSY/Marketing",
  "ETSY/Analytics",
  "BUSINESS/Opportunities",
  "BUSINESS/Experiments",
  "BUSINESS/Revenue",
  "BUSINESS/Research",
  "AI_LAB/Models",
  "AI_LAB/Datasets",
  "AI_LAB/Training",
  "AI_LAB/Evaluations",
  "AI_LAB/Experiments",
  "AI_LAB/Deployments",
] as const;

const CANONICAL_NOTES = [
  "RICK/Core/ACTIVE-PHASE.md",
  "RICK/Core/Current-Objective.md",
  "RICK/Core/Authority-Registry.md",
  "RICK/Core/VAULT-SYNC.md",
  "RICK/User/Preferences.md",
] as const;

async function dirExists(rel: string): Promise<boolean> {
  try {
    const st = await fs.stat(path.join(resolveVaultRoot(), rel));
    return st.isDirectory();
  } catch {
    return false;
  }
}

async function fileExists(rel: string): Promise<boolean> {
  try {
    const st = await fs.stat(path.join(resolveVaultRoot(), rel));
    return st.isFile();
  } catch {
    return false;
  }
}

async function main() {
  console.log("=== Phase 1 capability audit ===\n");
  const root = resolveVaultRoot();

  // 1. Vault root resolution (Cloud default)
  if (root.includes("vault") || process.env.RICK_VAULT_PATH) {
    pass(
      "vault root resolution",
      process.env.RICK_VAULT_PATH
        ? `RICK_VAULT_PATH=${process.env.RICK_VAULT_PATH}`
        : `default=${root}`,
    );
  } else gap("vault root resolution", root);

  // 2. Top-level roots from LOCKED-PLAN
  const top = await listVault("");
  const missingRoots = LOCKED_ROOTS.filter(
    (r) => !top.some((x) => x.replace(/\/$/, "") === r),
  );
  if (missingRoots.length === 0) {
    pass("LOCKED-PLAN top-level roots", LOCKED_ROOTS.join(", "));
  } else gap("LOCKED-PLAN top-level roots", `missing: ${missingRoots.join(", ")}`);

  // WEBSITES is an extension beyond LOCKED-PLAN Phase 1 tree (added for Phase 7)
  if (top.some((x) => x.replace(/\/$/, "") === "WEBSITES")) {
    partial(
      "WEBSITES root (Phase 7 extension)",
      "Present in vault schema; not in original LOCKED-PLAN Phase 1 tree — OK as later-phase scaffold",
    );
  }

  // 3. Required subdirectory tree on disk
  const missingDirs: string[] = [];
  for (const d of LOCKED_REQUIRED_DIRS) {
    if (!(await dirExists(d))) missingDirs.push(d);
  }
  const inConst = LOCKED_REQUIRED_DIRS.filter((d) =>
    (VAULT_DIRECTORIES as readonly string[]).includes(d),
  );
  if (missingDirs.length === 0 && inConst.length === LOCKED_REQUIRED_DIRS.length) {
    pass(
      "LOCKED-PLAN directory tree",
      `${LOCKED_REQUIRED_DIRS.length} required dirs on disk + in VAULT_DIRECTORIES`,
    );
  } else {
    gap(
      "LOCKED-PLAN directory tree",
      `missing=${missingDirs.join("|") || "none"}; const_miss=${LOCKED_REQUIRED_DIRS.length - inConst.length}`,
    );
  }

  // 4. Canonical Core / User notes
  const missingNotes: string[] = [];
  for (const n of CANONICAL_NOTES) {
    if (!(await fileExists(n))) missingNotes.push(n);
  }
  if (missingNotes.length === 0) {
    pass("canonical Core/User notes", CANONICAL_NOTES.join(", "));
  } else gap("canonical Core/User notes", missingNotes.join(", "));

  // 5. Retrieval (content checks)
  const active = await readVaultNote("RICK/Core/ACTIVE-PHASE.md");
  if (/PHASE/i.test(active)) pass("retrieval: active phase", "ACTIVE-PHASE readable");
  else gap("retrieval: active phase", "empty/unmatched");

  const prefs = await readVaultNote("RICK/User/Preferences.md");
  if (/STRAY|approval/i.test(prefs)) pass("retrieval: user preferences", "prefs readable");
  else gap("retrieval: user preferences", "missing markers");

  const auth = await readVaultNote("RICK/Core/Authority-Registry.md");
  if (/L3|denied until Michael approves/i.test(auth)) {
    pass("retrieval: authority / write gate doctrine", "Authority-Registry OK");
  } else gap("retrieval: authority / write gate doctrine", "markers missing");

  // 6. Read API
  const coreList = await listVault("RICK/Core");
  if (coreList.some((x) => x.includes("ACTIVE-PHASE"))) {
    pass("vault_list / vault_read API", `Core entries=${coreList.length}`);
  } else gap("vault_list / vault_read API", "ACTIVE-PHASE not listed");

  // 7. Write policy
  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: "RICK/Logs/p1-capability-audit.md",
      content: "# p1 audit\n",
      mode: "create",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("write policy: deny without approval", denied.message);
  else gap("write policy: deny without approval", "wrote without approval");

  const applied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: "RICK/Logs/p1-capability-audit.md",
      content: `# p1 audit\n\n${new Date().toISOString()}\n`,
      mode: "overwrite",
    }),
    { approved: true },
  );
  if (applied.ok) pass("write policy: apply with approval", applied.message);
  else gap("write policy: apply with approval", JSON.stringify(applied));

  // 8. Path safety
  try {
    await readVaultNote("../etc/passwd");
    gap("path safety", "traversal allowed");
  } catch (e) {
    pass("path safety", e instanceof Error ? e.message : String(e));
  }

  // 9. Sync contract docs
  const syncRepo = await fs
    .readFile(path.join(process.cwd(), "rick/VAULT-SYNC.md"), "utf8")
    .catch(() => "");
  const syncVault = await readVaultNote("RICK/Core/VAULT-SYNC.md");
  if (/Cloud Rick/i.test(syncRepo) && /share/i.test(syncVault) && /Cloud Rick/i.test(syncVault)) {
    pass("sync contract docs", "rick/VAULT-SYNC.md + vault Core copy");
  } else gap("sync contract docs", "missing or incomplete");

  // 10. Local init script
  try {
    await fs.access(path.join(process.cwd(), "scripts/init-obsidian-vault.ps1"));
    pass("local vault init script", "scripts/init-obsidian-vault.ps1");
  } catch {
    gap("local vault init script", "missing");
  }

  // 11. Obsidian skill
  const skills = await listSkills();
  if (skills.some((s) => s.id === "obsidian-vault" || s.name?.includes("obsidian"))) {
    pass("obsidian-vault skill", "skill registered");
  } else if (skills.some((s) => /obsidian/i.test(s.id) || /obsidian/i.test(s.name ?? ""))) {
    pass("obsidian-vault skill", "obsidian skill present");
  } else {
    // Fallback: file on disk
    try {
      await fs.access(path.join(process.cwd(), ".hermes/skills/obsidian-vault/SKILL.md"));
      pass("obsidian-vault skill", "SKILL.md on disk");
    } catch {
      gap("obsidian-vault skill", "missing");
    }
  }

  // 12. Templates (Decisions / Projects / Memory stubs)
  const templateDirs = ["RICK/Decisions", "RICK/Projects", "RICK/Memory"];
  const templateOk: string[] = [];
  for (const d of templateDirs) {
    const entries = await listVault(d);
    if (entries.length > 0) templateOk.push(d);
  }
  if (templateOk.length === templateDirs.length) {
    pass("template folders seeded", templateOk.join(", "));
  } else {
    partial(
      "template folders seeded",
      `ok=${templateOk.join("|")}; expect README stubs in each`,
    );
  }

  // 13. Cloud ↔ Local sync (architectural)
  partial(
    "Cloud Rick ↔ Local Rick live sync",
    "Same schema + RICK_VAULT_PATH + pull-sync + init script. Not a live bi-di daemon — Michael-driven sync is the Phase 1 contract",
  );

  // 14. Shared state (not just notes)
  const stateMarkers = [
    await fileExists("RICK/Core/ACTIVE-PHASE.md"),
    await fileExists("RICK/Core/Current-Objective.md"),
    await dirExists("RICK/Tasks"),
    await dirExists("RICK/Decisions"),
  ];
  if (stateMarkers.every(Boolean)) {
    pass(
      "shared state surfaces",
      "ACTIVE-PHASE + Current-Objective + Tasks/ + Decisions/ present",
    );
  } else gap("shared state surfaces", JSON.stringify(stateMarkers));

  const counts = {
    PASS: rows.filter((r) => r.status === "PASS").length,
    PARTIAL: rows.filter((r) => r.status === "PARTIAL").length,
    GAP: rows.filter((r) => r.status === "GAP").length,
  };
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(counts));
  console.log(JSON.stringify(rows, null, 2));
  if (counts.GAP > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
