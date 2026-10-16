/**
 * Rick eval scores for the Health page (read-only, no secrets).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { hermesHome } from "./poll-status.js";

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function readJson(file) {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

export function readRickEvalsHealth(env = process.env, now = new Date()) {
  const home = hermesHome(env);
  const file = path.join(home, "rick-evals", "latest.json");
  const parsed = readJson(file);
  // Only a run of a real model counts. The old golden-string check (no runKind) always scored 100 and is ignored.
  if (!parsed || parsed.kind !== "rick_evals_latest_v1" || parsed.runKind !== "model_run" || !parsed.modelId) {
    return {
      ok: false,
      overallScore: null,
      fixtureSetVersion: null,
      finishedAt: null,
      stale: true,
      areas: [],
      label: "No model has been scored yet. Run scripts/rick-evals-run.mts --model <id>; the score comes from what that model actually writes.",
      path: file,
    };
  }
  const finished = Date.parse(parsed.finishedAt || "");
  const stale =
    !Number.isFinite(finished) || now.getTime() - finished > MAX_AGE_MS;
  const areas = Array.isArray(parsed.areas)
    ? parsed.areas.map((a) => ({
        area: String(a.area || "").slice(0, 32),
        score: Number(a.score) || 0,
        passed: Boolean(a.passed),
      }))
    : [];
  const overallScore = Number(parsed.overallScore) || 0;
  const ok = Boolean(parsed.ok) && !stale;
  let label = `${String(parsed.modelId).slice(0, 60)}: overall ${overallScore}% — ${ok ? "PASS" : stale ? "STALE" : "FAIL"}`;
  if (areas.length) {
    label += ` (${areas.map((a) => `${a.area} ${a.score}%`).join(", ")})`;
  }
  if (stale && parsed.ok) {
    label += " — re-run evals (older than 7 days).";
  }
  return {
    ok,
    overallScore,
    fixtureSetVersion: String(parsed.fixtureSetVersion || ""),
    finishedAt: String(parsed.finishedAt || ""),
    stale,
    areas,
    label,
    path: file,
  };
}

export function renderRickEvalsHealthHtml(evals) {
  const rows = (evals.areas || [])
    .map(
      (a) =>
        `<tr><th>${a.area}</th><td>${a.score}%</td><td>${a.passed ? "PASS" : "FAIL"}</td></tr>`,
    )
    .join("");
  const finished = evals.finishedAt
    ? evals.finishedAt.slice(0, 19).replace("T", " ")
    : "—";
  return `<h2>Rick evals (fixed test sets)</h2>
    <p data-health-rick-evals="1">${evals.label || "No data"}</p>
    <p class="note">Last run: ${finished} · fixture set ${evals.fixtureSetVersion || "—"}. Run <code>scripts/rick-evals-run.mts</code> before switching models; gate with <code>scripts/rick-evals-before-model-switch.mts</code>.</p>
    ${rows ? `<table class="kv" data-health-rick-evals-table="1"><tbody>${rows}</tbody></table>` : ""}`;
}
