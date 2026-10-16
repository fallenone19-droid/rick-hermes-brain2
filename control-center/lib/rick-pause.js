/**
 * Rick's pause switch. One file, RICK_PAUSE.json in the Hermes home: {"paused": true, "reason": "...", "since": "..."}.
 * While paused the doctor starts NO new worker. Running jobs finish, the doctor keeps running and keeps landing
 * what Michael approved. Missing or unreadable file = not paused. Light on purpose (no Command Center imports)
 * so the loop doctor can read it. Reversible: set paused to false (or delete the file).
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

function hermesHomeDir(env) {
  if (env.HERMES_HOME) return env.HERMES_HOME;
  return path.join(env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local", "hermes");
}

export function pauseFilePath(env = process.env) {
  return env.RICK_PAUSE_FILE || path.join(hermesHomeDir(env), "RICK_PAUSE.json");
}

/** Pure. Only an explicit paused === true pauses; anything else is not paused. */
export function normalizePause(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const paused = r.paused === true;
  const reason = typeof r.reason === "string" && r.reason.trim() ? r.reason.trim().slice(0, 200) : "";
  const since = typeof r.since === "string" ? r.since : "";
  return { paused, reason: paused ? reason || "Paused" : "", since: paused ? since : "" };
}

export function readPause(env = process.env) {
  try {
    const file = pauseFilePath(env);
    if (!existsSync(file)) return normalizePause(null);
    return normalizePause(JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")));
  } catch {
    return normalizePause(null);
  }
}

/** The one switch. writePause({ paused: true, reason }) / writePause({ paused: false }). Atomic write. */
export function writePause(patch, env = process.env, now = new Date()) {
  const next = normalizePause({
    paused: patch?.paused === true,
    reason: patch?.reason,
    since: patch?.paused === true ? now.toISOString() : "",
  });
  const file = pauseFilePath(env);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ paused: next.paused, reason: next.reason, since: next.since }, null, 2));
  renameSync(tmp, file);
  return next;
}

/** One plain-English sentence for the doctor log, Health and the banner. Empty when not paused. */
export function pauseSentence(p) {
  return p?.paused ? `Paused: ${p.reason || "Paused"}. No new workers start; running ones finish.` : "";
}
