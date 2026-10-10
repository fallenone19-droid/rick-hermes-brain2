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
  const timeZone = env.RICK_CHAT_TIMEZONE || "America/New_York";
  const day = todayInTimeZone(new Date(), timeZone);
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
    landsToday: readLandsOnLocalDay(repo, day, timeZone),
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
    "RULE: Do not tell Michael to approve a gate or pull request that is not listed under PENDING_GATES. Mentioning a landed pull request is allowed. If PENDING_GATES is NONE, say nothing is waiting on his Approve.",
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

function isApproveInstructionForNonPending(sentence, ids, prs) {
  if (!/approv/i.test(sentence)) return false;
  const found = sentence.match(/dhg_[a-f0-9]+/gi) || [];
  if (found.some((id) => !ids.has(id.toLowerCase()))) return true;
  const prHits = [...sentence.matchAll(/\bPR\s*#?\s*(\d+)\b/gi)].map((m) => m[1]);
  return prHits.some((n) => !prs.has(n));
}

/**
 * Rewrite only an instruction to approve a gate or pull request that is not
 * PENDING. Landed pull requests stay in the reply. The rest of the reply stays.
 */
export function scrubNonPendingGateCitations(text, pending) {
  const { ids, prs } = pendingSets(pending);
  const source = String(text || "");
  return source
    .split(/(\n)/)
    .map((part) => {
      if (part === "\n") return part;
      return part
        .split(/(?<=[.!?])\s+/)
        .map((sentence) =>
          isApproveInstructionForNonPending(sentence, ids, prs)
            ? "That is not a PENDING gate, so do not approve it."
            : sentence,
        )
        .join(" ");
    })
    .join("");
}

export function todayInTimeZone(now = new Date(), timeZone = "America/New_York") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function readLandsOnLocalDay(repo, day, timeZone = "America/New_York") {
  if (!repo || !day) return [];
  try {
    const text = git(repo, ["log", "-n", "120", "--format=%cI%x09%s", "origin/main"]);
    const lands = [];
    const seen = new Set();
    for (const line of text.split(/\r?\n/)) {
      const tab = line.indexOf("\t");
      if (tab < 0) continue;
      const when = new Date(line.slice(0, tab));
      if (Number.isNaN(when.getTime())) continue;
      if (todayInTimeZone(when, timeZone) !== day) continue;
      const subject = line.slice(tab + 1).trim();
      const pr = subject.match(/\(#(\d+)\)/);
      if (!pr || seen.has(pr[1])) continue;
      seen.add(pr[1]);
      lands.push(subject);
    }
    return lands;
  } catch {
    return [];
  }
}

/**
 * Local answer for "what landed today" / "is anything waiting on me".
 * Returns null when the question is not that.
 */
export function answerLandsAndWaiting(message, facts) {
  const m = String(message || "");
  const asksLands = /landed today|what landed|lands today/i.test(m);
  const asksWaiting = /waiting on me|anything waiting/i.test(m);
  if (!asksLands && !asksWaiting) return null;
  const lines = [];
  if (asksLands) {
    const lands = facts?.landsToday || [];
    lines.push(
      lands.length
        ? "Today's lands:\n" + lands.map((line) => `- ${line}`).join("\n")
        : "Nothing landed today.",
    );
  }
  if (asksWaiting) {
    const pending = facts?.pending || [];
    lines.push(
      pending.length
        ? pending
            .map((g) => `Waiting on you: ${g.id} PR ${g.pr ?? "?"} — ${g.plainEnglish}`)
            .join("\n")
        : "Nothing waiting on you.",
    );
  }
  return lines.join("\n\n");
}
