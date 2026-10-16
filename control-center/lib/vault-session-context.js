/**
 * Read-only RickVault context for Command Center session-open and chat.
 * Create/update of notes happens in rick-vault-journal.ps1. This module only reads.
 */
import fs from "node:fs";
import path from "node:path";

const CURRENT_STATE_REL = path.join("02 Current State", "Current State.md");
const REVIEW_MD_REL = path.join("02 Current State", "Claude Handoff", "REVIEW.md");
const HUMAN_REL = path.join("01 Human", "User Model.md");
const MAX_CHARS = 6000;
const REVIEW_MAX_CHARS = 4000;

export function resolveRickVaultPath() {
  const fromEnv = process.env.RICK_VAULT_PATH && process.env.RICK_VAULT_PATH.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const candidates = [
    "/mnt/c/Users/falle/OneDrive/Desktop/RickVault",
    "C:\\Users\\falle\\OneDrive\\Desktop\\RickVault",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function readCapped(root, rel, maxChars = MAX_CHARS) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) return { rel, present: false, text: "" };
  const text = fs.readFileSync(full, "utf8").replace(/^\uFEFF/, "");
  return {
    rel: rel.replace(/\\/g, "/"),
    present: true,
    text: text.slice(0, maxChars),
    truncated: text.length > maxChars,
  };
}

export function loadVaultSessionContext() {
  const root = resolveRickVaultPath();
  if (!root) {
    return { loaded: false, reason: "VAULT_PATH_MISSING", notes: [] };
  }
  const notes = [
    readCapped(root, CURRENT_STATE_REL),
    readCapped(root, HUMAN_REL),
    readCapped(root, REVIEW_MD_REL, REVIEW_MAX_CHARS),
  ];
  return {
    loaded: notes.some((n) => n.present),
    vaultPath: root,
    notes,
  };
}

export function formatVaultSessionPrompt() {
  const ctx = loadVaultSessionContext();
  if (!ctx.loaded) return "RickVault: NOT_LOADED";
  const parts = ["RickVault loaded (read-only). Do not invent facts beyond these notes."];
  for (const note of ctx.notes) {
    if (!note.present) {
      parts.push(note.rel + ": MISSING");
      continue;
    }
    parts.push("----- " + note.rel + " -----");
    parts.push(note.text);
  }
  return parts.join("\n");
}
