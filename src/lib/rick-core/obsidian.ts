/**
 * Phase 1 — Obsidian vault as shared persistent brain.
 * Cloud Rick and Local Rick share this vault as state, not just notes.
 *
 * Write policy (locked): default agent access is READ.
 * Writes require explicit approval (L2+) and go through propose/apply helpers.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { RickError } from "@/lib/rick-core/errors";

export const VAULT_DIRECTORIES = [
  "RICK/Core",
  "RICK/Memory",
  "RICK/User",
  "RICK/Projects",
  "RICK/Skills",
  "RICK/Research",
  "RICK/Research/Runs",
  "RICK/Research/Indexes",
  "RICK/Research/Topics",
  "RICK/Research/Trends",
  "RICK/Research/User Notes",
  "RICK/Opportunities",
  "RICK/Opportunities/Scout Runs",
  "RICK/Feedback",
  "RICK/Execution",
  "RICK/Software Factory",
  "RICK/Software Verification",
  "RICK/Workers",
  "RICK/Analytics",
  "RICK/Control Deck Analytics",
  "RICK/Decisions",
  "RICK/Tasks",
  "RICK/Experiments",
  "RICK/Market Intelligence",
  "RICK/Models",
  "RICK/Hybrid",
  "RICK/Autonomy",
  "RICK/Autonomy/Levels",
  "RICK/Autonomy/Decisions",
  "RICK/Autonomy/Escalations",
  "RICK/Autonomy/Policies",
  "RICK/Learn",
  "RICK/Learn/Cycles",
  "RICK/Learn/Lessons",
  "RICK/Learn/Strategies",
  "RICK/Learn/Policies",
  "RICK/Command",
  "RICK/Command/Projects",
  "RICK/Command/Intelligence",
  "RICK/Command/Recommendations",
  "RICK/Command/Policies",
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
  "VIDEOS/Repurpose",
  "CODING/Projects",
  "CODING/Specifications",
  "CODING/Architecture",
  "CODING/Tests",
  "CODING/Releases",
  "WEBSITES/Projects",
  "WEBSITES/Briefs",
  "WEBSITES/Content",
  "WEBSITES/Launches",
  "WEBSITES/Maintenance",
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

/** Repo mirror used by Cloud Rick. Local Rick may override via RICK_VAULT_PATH. */
export function resolveVaultRoot(): string {
  return (
    process.env.RICK_VAULT_PATH?.trim() ||
    path.join(process.cwd(), "vault")
  );
}

export function vaultNoteStub(title: string, body: string): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    "---",
    `title: ${title}`,
    "authority: stub",
    `updated: ${today}`,
    "---",
    "",
    `# ${title}`,
    "",
    body.trim(),
    "",
  ].join("\n");
}

function assertSafeRel(relPath: string): string {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..")) {
    throw new RickError("UNSAFE_PATH", `Unsafe vault path: ${relPath}`, {
      relPath,
    });
  }
  return normalized;
}

export async function listVault(relDir = ""): Promise<string[]> {
  const root = resolveVaultRoot();
  const dir = path.join(root, assertSafeRel(relDir || "."));
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
    .sort((a, b) => a.localeCompare(b));
}

export async function readVaultNote(relPath: string): Promise<string> {
  const root = resolveVaultRoot();
  const full = path.join(root, assertSafeRel(relPath));
  return fs.readFile(full, "utf8");
}

export type VaultWriteProposal = {
  relPath: string;
  content: string;
  mode: "create" | "overwrite";
  requiresApproval: true;
  note: string;
};

/** Propose a vault write — does not touch disk until applyVaultWrite. */
export function proposeVaultWrite(opts: {
  relPath: string;
  content: string;
  mode?: "create" | "overwrite";
}): VaultWriteProposal {
  return {
    relPath: assertSafeRel(opts.relPath),
    content: opts.content,
    mode: opts.mode ?? "create",
    requiresApproval: true,
    note: "Vault writes need Michael approval (L2+). Default agent mode is read-only.",
  };
}

export async function applyVaultWrite(
  proposal: VaultWriteProposal,
  opts?: { approved?: boolean },
): Promise<{ ok: boolean; path: string; message: string }> {
  if (!opts?.approved) {
    return {
      ok: false,
      path: proposal.relPath,
      message: "Rejected: vault write not approved.",
    };
  }
  const root = resolveVaultRoot();
  const full = path.join(root, proposal.relPath);
  try {
    await fs.access(full);
    if (proposal.mode === "create") {
      return {
        ok: false,
        path: proposal.relPath,
        message: "File exists; use mode=overwrite with approval.",
      };
    }
  } catch {
    /* create path */
  }
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, proposal.content, "utf8");
  return {
    ok: true,
    path: proposal.relPath,
    message: `Wrote ${proposal.relPath}`,
  };
}

export async function ensureVaultSkeleton(): Promise<string[]> {
  const root = resolveVaultRoot();
  const created: string[] = [];
  for (const dir of VAULT_DIRECTORIES) {
    const full = path.join(root, dir);
    await fs.mkdir(full, { recursive: true });
    const readme = path.join(full, "README.md");
    try {
      await fs.access(readme);
    } catch {
      await fs.writeFile(
        readme,
        vaultNoteStub(
          dir,
          "Shared Cloud Rick <-> Local Rick state folder. Fill during the owning phase.",
        ),
        "utf8",
      );
      created.push(dir);
    }
  }
  return created;
}
