/**
 * The status strip above the chat (approved v3 mockup): is Rick working, on what, spend, the last Inspector grade, the trust
 * ladder level. Plain words only. Every value comes from a file Rick already writes; a missing file just leaves that part out.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { escapeHtml } from "./html.js";
import { readSpendStatus } from "./spend-status.js";

function hermesHome(env) {
  return env.HERMES_HOME || path.join(env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local", "hermes");
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch {
    return null;
  }
}

/** The newest Inspector verdict's grade, or null. Looked up once per few seconds: the jobs folder holds hundreds of files. */
const gradeMemo = new Map();
const GRADE_MEMO_MS = 10_000;
export function lastInspectorGrade(env = process.env) {
  try {
    const dir = path.join(hermesHome(env), "rick-inspections", "jobs");
    if (!existsSync(dir)) return null;
    const hit = gradeMemo.get(dir);
    if (hit && Date.now() - hit.at < GRADE_MEMO_MS) return hit.grade;
    const grade = newestGrade(dir);
    gradeMemo.set(dir, { at: Date.now(), grade });
    return grade;
  } catch {
    return null;
  }
}

function newestGrade(dir) {
  try {
    let best = null;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".outcome.json")) continue;
      const m = statSync(path.join(dir, f)).mtimeMs;
      if (!best || m > best.m) best = { f, m };
    }
    const grade = best ? readJson(path.join(dir, best.f))?.decision?.verdict?.grade : null;
    return typeof grade === "string" && /^[A-F]$/.test(grade) ? grade : null;
  } catch {
    return null;
  }
}

export function readChatStatusStrip({ working = false, task = "", env = process.env } = {}) {
  const spend = readSpendStatus(undefined, env);
  const ladder = readJson(path.join(hermesHome(env), "RICK_TRUST_LADDER.json"));
  return {
    working: Boolean(working),
    task: String(task || ""),
    spend: spend.reported ? { usd: spend.estimatedUsd, cap: spend.capUsd } : null,
    grade: lastInspectorGrade(env),
    level: Number.isFinite(Number(ladder?.level)) ? Number(ladder.level) : null,
  };
}

/** A→B green, C yellow, D/F red (the same colours as the mockup). */
export function gradeClass(g) {
  return /^[AB]$/.test(g) ? "g-b" : g === "C" ? "g-c" : "g-f";
}

export function renderChatStatusStrip(s) {
  const parts = [`<span class="strip-state ${s.working ? "on" : ""}">● ${s.working ? "Working" : "Idle"}</span>`];
  if (s.task) parts.push(`<span>Worker: ${escapeHtml(s.task.replace(/^michael-/, "").slice(0, 48))}</span>`);
  if (s.spend) parts.push(`<span>Cursor spend <b>$${Math.round(s.spend.usd)}</b> / $${Math.round(s.spend.cap)} <small>(estimate)</small></span>`);
  if (s.grade) parts.push(`<span>Last Inspector grade <b class="gr ${gradeClass(s.grade)}">${escapeHtml(s.grade)}</b></span>`);
  if (s.level != null) parts.push(`<span class="pill">Trust ladder: Level ${s.level}</span>`);
  return `<div class="chat-status" id="chat-status" role="status">${parts.join("")}</div>`;
}
