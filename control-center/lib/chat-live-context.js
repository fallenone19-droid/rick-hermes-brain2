/**
 * Facts reloaded on every chat turn. The model must not tell Michael to
 * approve a gate that is not PENDING in the gate store.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import {
  listDiscordGateRecords,
  listPendingMichaelGates,
} from "./discord-gate-inbox.js";
import { loadVaultSessionContext } from "./vault-session-context.js";
import { readRuntimeIdentity } from "./runtime-identity.js";

function git(repo, args) {
  return execFileSync("git", args, {
    cwd: repo,
    encoding: "utf8",
    timeout: 4000,
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

export function resolveMainRepo(env = process.env) {
  const candidates = [env.RICK_MAIN_REPO, "/home/omni/rick-dev"].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(`${dir}/.git`) || fs.existsSync(`${dir}/HEAD`)) return dir;
  }
  return null;
}

export function readOriginMain(repo) {
  if (!repo) return null;
  try {
    const sha = git(repo, ["rev-parse", "origin/main"]);
    return /^[0-9a-f]{40}$/i.test(sha) ? sha.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function readRecentLands(repo, limit = 12) {
  if (!repo) return [];
  try {
    const text = git(repo, ["log", "-n", String(limit), "--oneline", "origin/main"]);
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export function buildLiveChatFacts(env = process.env) {
  const repo = resolveMainRepo(env);
  const pending = listPendingMichaelGates(env);
  const pendingIds = new Set(pending.map((item) => item.id));
  const records = listDiscordGateRecords(env).filter((row) => pendingIds.has(row.gate.gate_id));
  const byId = new Map(records.map((row) => [row.gate.gate_id, row.gate]));
  const vault = loadVaultSessionContext();
  const current = (vault.notes || []).find((note) =>
    String(note.rel || "").includes("02 Current State"),
  );
  let running = null;
  try {
    running = readRuntimeIdentity().commit || null;
  } catch {
    running = null;
  }
  return {
    main: readOriginMain(repo),
    running,
    pending: pending.map((item) => ({
      id: item.id,
      pr: byId.get(item.id)?.pr_number ?? null,
      plainEnglish: item.plainEnglish || item.why || "Waiting for your Approve.",
      what: item.what,
    })),
    lands: readRecentLands(repo, 12),
    currentState: current && current.present ? String(current.text || "") : "",
  };
}

export function formatLiveChatFacts(facts) {
  const pendingLines = facts.pending.length
    ? facts.pending
        .map((g) => `${g.id} PR ${g.pr ?? "?"} — ${g.plainEnglish}`)
        .join("\n")
    : "NONE";
  const state = facts.currentState
    ? facts.currentState.slice(0, 2500)
    : "MISSING";
  return [
    "LIVE_CHAT_FACTS (reloaded this turn. This block overrides older messages in the thread.):",
    `MAIN=${facts.main || "UNKNOWN"}`,
    `RUNNING_COMMIT=${facts.running || "UNKNOWN"}`,
    "PENDING_GATES (the only gates Michael may be asked to Approve):",
    pendingLines,
    "RECENT_LANDS (already on main. Do not ask Michael to approve these.):",
    (facts.lands || []).join("\n") || "UNKNOWN",
    "02 Current State (read-only vault note):",
    state,
    "RULE: Never tell Michael to approve a gate or pull request that is not listed under PENDING_GATES. Never cite a dhg_ id that is not listed under PENDING_GATES. If PENDING_GATES is NONE, say nothing is waiting on his Approve.",
  ].join("\n");
}

function pendingSets(pending) {
  const ids = new Set((pending || []).map((g) => String(g.id || "").toLowerCase()));
  const prs = new Set(
    (pending || [])
      .map((g) => (g.pr == null ? "" : String(g.pr)))
      .filter(Boolean),
  );
  return { ids, prs };
}

/**
 * Drop lines that cite a gate id which is not PENDING, or that ask Michael
 * to approve a pull request which is not PENDING.
 */
export function scrubNonPendingGateCitations(text, pending) {
  const { ids, prs } = pendingSets(pending);
  const lines = String(text || "").split(/\n/);
  const kept = [];
  for (const line of lines) {
    const found = line.match(/dhg_[a-f0-9]+/gi) || [];
    if (found.some((id) => !ids.has(id.toLowerCase()))) continue;
    const asksApprove = /approv/i.test(line);
    const prHits = [...line.matchAll(/\bPR\s*#?\s*(\d+)\b/gi)].map((m) => m[1]);
    if (asksApprove && prHits.some((n) => !prs.has(n))) continue;
    kept.push(line);
  }
  const body = kept.join("\n").trim();
  if (body) return body;
  if (pending && pending.length) {
    return pending
      .map((g) => `Waiting on you: ${g.id} PR ${g.pr ?? "?"} — ${g.plainEnglish}`)
      .join("\n");
  }
  return "Nothing is waiting on your Approve.";
}
