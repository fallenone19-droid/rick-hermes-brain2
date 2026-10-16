/**
 * Rick's report card for the Health page and the Night shift (morning) report. Read-only: the cards are written by
 * src/lib/rick-report-card (cards.json in the Hermes folder). One system: this file only reads and formats.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { hermesHome } from "./poll-status.js";

const TREND = { up: "getting better", down: "getting worse", flat: "steady", new: "too new to tell" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function readReportCard(env = process.env) {
  const empty = { ok: false, updatedAt: null, rollup: [], lines: [], recent: [], label: "No report card yet" };
  try {
    const file = path.join(hermesHome(env), "rick-report-cards", "cards.json");
    if (!existsSync(file)) return empty;
    const p = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
    const rollup = Array.isArray(p.rollup) ? p.rollup : [];
    const cards = Array.isArray(p.cards) ? p.cards : [];
    const lines = rollup.map(
      (r) => `${r.area}: ${r.grade} (${r.average}/100 over ${r.count} tasks, ${TREND[r.trend] || r.trend})${(r.topProblems || []).length ? `. Top problems: ${r.topProblems.map((x) => `${x.why} (${x.count}x)`).join("; ")}` : ""}`,
    );
    const recent = [...cards].sort((a, b) => String(b.landedAt).localeCompare(String(a.landedAt))).slice(0, 5);
    return { ok: true, updatedAt: p.updatedAt || null, rollup, lines, recent, label: `${cards.length} landed pull requests graded` };
  } catch {
    return empty;
  }
}

export function renderReportCardHtml(rc) {
  if (!rc.ok) return `<h2>Rick's report card</h2><p data-health-report-card="1">${esc(rc.label)}</p>`;
  const rows = rc.rollup
    .map(
      (r) =>
        `<tr><th>${esc(r.area)}</th><td>${esc(r.grade)} (${esc(r.average)}/100, ${esc(r.count)} tasks)</td><td>${esc(TREND[r.trend] || r.trend)}</td><td>${esc((r.topProblems || []).map((x) => `${x.why} (${x.count}x)`).join("; "))}</td></tr>`,
    )
    .join("");
  const recent = rc.recent.map((c) => `<li><strong>PR ${esc(c.pr)} ${esc(c.grade)}</strong> ${esc(c.roadmapItem)}: ${esc(c.didWell)} ${esc(c.improve)}</li>`).join("");
  return `<h2>Rick's report card</h2>
    <p data-health-report-card="1">${esc(rc.label)}. A is clean (95 and up); the cards come from the approval gates, the doctor log and the job records.</p>
    <table class="kv" data-health-report-card-table="1"><thead><tr><th>Area</th><th>Grade</th><th>Trend</th><th>Top problems</th></tr></thead><tbody>${rows}</tbody></table>
    <h3>Latest landed work</h3><ul>${recent}</ul>`;
}

/** Section for the Night shift (morning) report: the same record, as short lines. */
export function renderReportCardSectionHtml(rc) {
  if (!rc.ok) return `<section class="dash-card"><h2>Rick's report card</h2><p>No report card yet.</p></section>`;
  return `<section class="dash-card"><h2>Rick's report card</h2><ul>${rc.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></section>`;
}
