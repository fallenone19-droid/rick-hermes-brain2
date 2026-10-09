/**
 * Home at a glance. Real gate files, keepalive status, and status-log lines.
 * Does not invent a repair when the log does not have one.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { listDiscordGateAttentionItems } from "./discord-gate-inbox.js";
import { readKeepaliveStatus } from "./control-center-keepalive-status.js";

function hermesHome(env = process.env) {
  if (env.RICK_STATUS_EVENTS_FILE) return null;
  const base = env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(base, "hermes");
}

export function statusEventsPath(env = process.env) {
  if (env.RICK_STATUS_EVENTS_FILE) return env.RICK_STATUS_EVENTS_FILE;
  return path.join(hermesHome(env), "rick-discord-status", "events.jsonl");
}

export function classifyStatusKind(kind) {
  const k = String(kind || "").toLowerCase();
  if (k === "land" || k === "landed") return "land";
  if (k === "fail" || k === "failed" || k === "heal_failed") return "failure";
  if (k === "heal" || k === "healed" || k === "self-heal") return "self-heal";
  if (k === "sync") return "sync";
  if (k === "decision") return "decision";
  return k || "event";
}

function firstLine(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

export function readStatusEvents(env = process.env, limit = 12) {
  const file = statusEventsPath(env);
  if (!existsSync(file)) return [];
  let text = "";
  try {
    text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  } catch {
    return [];
  }
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line);
      rows.push({
        at: String(parsed.at || ""),
        kind: classifyStatusKind(parsed.kind),
        rawKind: String(parsed.kind || ""),
        pr: String(parsed.pr || ""),
        gateId: String(parsed.gate_id || ""),
        commit: String(parsed.commit || "").slice(0, 12),
        discordState: String(parsed.discord_state || ""),
        detail: firstLine(parsed.detail),
      });
    } catch {
      /* skip a bad line */
    }
  }
  return rows.slice(-limit);
}

export function buildHomeGlance(env = process.env) {
  const gates = listDiscordGateAttentionItems(env);
  const pending = gates.filter((g) => g.status === "PENDING");
  const landed = gates.filter((g) => g.status === "CONSUMED").slice(0, 5);
  const failedGates = gates.filter((g) => g.status === "STALE" || g.status === "DENIED").slice(0, 5);
  const keepalive = readKeepaliveStatus(undefined, env);
  const events = readStatusEvents(env);
  const latestFailure = [...events].reverse().find((e) => e.kind === "failure") || null;
  const latestHeal = [...events].reverse().find((e) => e.kind === "self-heal") || null;
  const repairing =
    Boolean(latestHeal) &&
    (!latestFailure || latestHeal.at > latestFailure.at);
  const current = pending[0] || null;
  const feed = [
    ...events.map((e) => ({
      at: e.at,
      kind: e.kind,
      text: [
        e.kind,
        e.pr ? `PR ${e.pr}` : "",
        e.gateId,
        e.discordState,
        e.detail,
      ]
        .filter(Boolean)
        .join(" · "),
    })),
    ...pending.slice(0, 3).map((g) => ({
      at: g.createdAt || "",
      kind: "gate",
      text: `${g.id} · ${g.plainEnglish}`,
    })),
    ...landed.slice(0, 3).map((g) => ({
      at: g.createdAt || "",
      kind: "land",
      text: `${g.id} · ${g.plainEnglish}`,
    })),
  ];
  return {
    doing: current
      ? `Waiting on you for ${current.what}.`
      : "No Discord gate is waiting on you.",
    why: current ? current.why : "The gate store has no pending Approve.",
    task: current?.task || null,
    roadmap: current?.project || null,
    waiting: pending.map((g) => ({ id: g.id, text: `${g.what}. ${g.plainEnglish}` })),
    failed: failedGates.map((g) => ({ id: g.id, text: g.plainEnglish })),
    landed: landed.map((g) => ({ id: g.id, text: g.plainEnglish })),
    repairing,
    repairText: repairing
      ? `Self-heal ${latestHeal.at}`
      : latestFailure
        ? `Last failure ${latestFailure.rawKind}. Not repaired in the status log.`
        : "No failure in the status log.",
    listener: keepalive.installed
      ? keepalive.listening
        ? "UP"
        : "DOWN"
      : "NO_STATUS",
    feed,
  };
}
