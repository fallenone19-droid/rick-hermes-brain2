/**
 * Health view of the doctor's estimated Cursor spend for the current credit period. No secrets.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export function spendStatusPath(env = process.env) {
  if (env.RICK_SPEND_STATUS) return env.RICK_SPEND_STATUS;
  const base = env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(base, "hermes", "rick-spend", "STATUS.json");
}

export function readSpendStatus(filePath, env = process.env) {
  try {
    const p = JSON.parse(readFileSync(filePath || spendStatusPath(env), "utf8").replace(/^﻿/, ""));
    return {
      reported: true,
      estimatedUsd: Number(p.estimatedUsd) || 0,
      capUsd: Number(p.capUsd) || 0,
      launches: Number(p.launches) || 0,
      reached: p.reached === true,
      periodEnd: p.periodEnd ? String(p.periodEnd) : null,
    };
  } catch {
    return { reported: false, estimatedUsd: 0, capUsd: 0, launches: 0, reached: false, periodEnd: null };
  }
}

export function spendStatusRow(s) {
  if (!s.reported) return "Not reported yet (the doctor writes it each pass)";
  const base = `about $${s.estimatedUsd.toFixed(2)} of $${s.capUsd.toFixed(2)} (estimate, ${s.launches} launches)`;
  return s.reached ? `STOPPED: cap reached, ${base}` : base;
}
