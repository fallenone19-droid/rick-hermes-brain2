/**
 * Rick's report card for the Health page and the Night shift (morning) report. Read-only: the cards are written by
 * src/lib/rick-report-card (cards.json in the Hermes folder). One system: this file only reads and formats.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { hermesHome } from "./poll-status.js";
import { readdirSync, statSync } from "node:fs";

const TREND = { up: "getting better", down: "getting worse", flat: "steady", new: "too new to tell" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Training examples saved for Rick's own model (outside the repo): counts and size, for Health. */
export function readTrainingDatasetSize(env = process.env) {
  const root = path.join(hermesHome(env), "rick-training-dataset");
  const list = (d) => {
    try {
      return readdirSync(path.join(root, d)).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
  };
  const bytes = (d) => list(d).reduce((n, f) => { try { return n + statSync(path.join(root, d, f)).size; } catch { return n; } }, 0);
  return { good: list("good").length, negative: list("negative").length, kb: Math.round((bytes("good") + bytes("negative")) / 1024) };
}

export function readReportCard(env = process.env) {
  const training = readTrainingDatasetSize(env);
  const empty = { ok: false, training, updatedAt: null, rollup: [], lines: [], recent: [], label: "No report card yet" };
  try {
    const file = path.join(hermesHome(env), "rick-report-cards", "cards.json");
    if (!existsSync(file)) return empty;
    const p = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
    const rollup = Array.isArray(p.rollup) ? p.rollup : [];
    const cards = Array.isArray(p.cards) ? p.cards : [];
    const lines = rollup.map(
      (r) => `${r.area}: ${r.grade} (${r.average}/100 over ${r.count} tasks, ${r.inspected ?? 0} inspected on the work, ${TREND[r.trend] || r.trend})${(r.topProblems || []).length ? `. Top problems: ${r.topProblems.map((x) => `${x.why} (${x.count}x)`).join("; ")}` : ""}`,
    );
    const weekly = (Array.isArray(p.weekly) ? p.weekly : []).map((w) => `${w.area}: this week ${w.thisGrade ? `${w.thisGrade} (${w.thisWeek})` : "no landings"}, last week ${w.lastGrade ? `${w.lastGrade} (${w.lastWeek})` : "no landings"}, ${w.change === "better" ? "getting better" : w.change === "worse" ? "getting worse" : w.change === "steady" ? "steady" : "not enough data to compare"}`);
    const recent = [...cards].sort((a, b) => String(b.landedAt).localeCompare(String(a.landedAt))).slice(0, 5);
    return { ok: true, training, updatedAt: p.updatedAt || null, rollup, lines, weekly, recent, label: `${cards.length} landed pull requests graded, ${cards.filter((c) => c.basis === "work").length} of them by inspecting the work (the rest are provisional)` };
  } catch {
    return empty;
  }
}

export function renderReportCardHtml(rc) {
  if (!rc.ok) return `<h2>Rick's report card</h2><p data-health-report-card="1">${esc(rc.label)}</p><p data-health-training-dataset="1">Training data for Rick's own model: ${esc(rc.training.good)} good and ${esc(rc.training.negative)} negative examples, ${esc(rc.training.kb)} KB.</p>`;
  const rows = rc.rollup
    .map(
      (r) =>
        `<tr><th>${esc(r.area)}</th><td>${esc(r.grade)} (${esc(r.average)}/100, ${esc(r.count)} tasks, ${esc(r.inspected ?? 0)} inspected)</td><td>${esc(TREND[r.trend] || r.trend)}</td><td>${esc((r.topProblems || []).map((x) => `${x.why} (${x.count}x)`).join("; "))}</td></tr>`,
    )
    .join("");
  const recent = rc.recent.map((c) => `<li><strong>PR ${esc(c.pr)} ${esc(c.grade)}${c.basis === "work" ? "" : " (provisional)"}</strong> ${esc(c.roadmapItem)}: ${esc(c.didWell)} ${esc(c.improve)}</li>`).join("");
  return `<h2>Rick's report card</h2>
    <p data-health-report-card="1">${esc(rc.label)}. A grade comes from an inspector that ran or opened the work. A card marked provisional only reflects how smoothly the paperwork went and never sends work back.</p>
    <table class="kv" data-health-report-card-table="1"><thead><tr><th>Area</th><th>Grade</th><th>Trend</th><th>Top problems</th></tr></thead><tbody>${rows}</tbody></table>
    <p data-health-training-dataset="1">Training data for Rick's own model: ${esc(rc.training.good)} good and ${esc(rc.training.negative)} negative examples, ${esc(rc.training.kb)} KB (scrubbed, kept outside the repo).</p>
    <h3>This week against last week</h3><ul data-health-report-card-weekly="1">${(rc.weekly || []).map((l) => `<li>${esc(l)}</li>`).join("") || "<li>Not enough landed work yet.</li>"}</ul>
    <h3>Latest landed work</h3><ul>${recent}</ul>`;
}

/** Section for the Night shift (morning) report: the same record, as short lines. */
export function renderReportCardSectionHtml(rc) {
  if (!rc.ok) return `<section class="dash-card"><h2>Rick's report card</h2><p>No report card yet.</p></section>`;
  return `<section class="dash-card"><h2>Rick's report card</h2><ul>${rc.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></section>`;
}
