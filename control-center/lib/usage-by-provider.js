/**
 * "Usage by provider today" for the Health page: which provider and model did the worker jobs launched today,
 * and where each is billed. Read from the doctor's mirror (rick-linux-mirror/SNAPSHOT.json), which lists every job
 * with its adapter, model and creation time. Pure apart from the file read.
 *
 * Today = the UTC day, the same day the daily launch cap counts. Cost is NOT known here: Rick does not read the
 * Cursor usage page, so the line says where each launch is billed, not how much it cost.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const NAMES = {
  "cursor-cloud": "Cursor cloud agent",
  "claude-code": "Claude Code",
  "ollama-cloud": "Ollama Cloud",
  "local-process": "local process on the PC",
  "local-mock": "test stand-in",
};
const BILLED = {
  "cursor-cloud": "billed to the Cursor account",
  "claude-code": "billed to the Claude plan",
  "ollama-cloud": "billed to the Ollama plan",
  "local-process": "free (own PC)",
  "local-mock": "free",
};
const ACTIVE = new Set(["QUEUED", "LAUNCHING", "RUNNING"]);
const DONE = new Set(["SUCCEEDED"]);

function hermesHome(env) {
  return env.HERMES_HOME || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "");
}

/** Pure. jobs: [{ created_at, adapter, model, state }]. */
export function usageByProvider(jobs, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const groups = new Map();
  let total = 0;
  for (const job of Array.isArray(jobs) ? jobs : []) {
    if (!String(job?.created_at || "").startsWith(day)) continue;
    total += 1;
    const adapter = String(job.adapter || "unknown");
    const model = job.model ? String(job.model) : adapter === "cursor-cloud" ? "model not recorded" : "no paid model";
    const key = `${adapter}|${model}`;
    const g = groups.get(key) || { adapter, model, launches: 0, finished: 0, running: 0, failed: 0 };
    g.launches += 1;
    const state = String(job.state || "");
    if (DONE.has(state)) g.finished += 1;
    else if (ACTIVE.has(state)) g.running += 1;
    else g.failed += 1;
    groups.set(key, g);
  }
  const rows = [...groups.values()].sort((a, b) => b.launches - a.launches);
  const lines = rows.map(
    (g) =>
      `${NAMES[g.adapter] || g.adapter}, ${g.model}: ${g.launches} launch${g.launches === 1 ? "" : "es"} (${g.finished} finished, ${g.running} running, ${g.failed} ended without a result), ${BILLED[g.adapter] || "billing unknown"}`,
  );
  return { day, total, rows, lines, label: total ? `Usage by provider today (${day}, UTC): ${total} launch${total === 1 ? "" : "es"}.` : `Usage by provider today (${day}, UTC): no launches yet.` };
}

export function readUsageByProvider(env = process.env, now = new Date()) {
  const home = hermesHome(env);
  const file = env.RICK_LINUX_MIRROR_SNAPSHOT || (home ? path.join(home, "rick-linux-mirror", "SNAPSHOT.json") : "");
  let jobs = [];
  try {
    if (file && existsSync(file)) jobs = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")).jobs || [];
  } catch {
    jobs = [];
  }
  return usageByProvider(jobs, now);
}
