/**
 * The Inspector on the Health page (read-only): is it on, is anything waiting (and why), the latest verdicts, and what the
 * inspections cost in Claude usage. Files are written by src/lib/rick-inspector in the Hermes folder (rick-inspections/).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { hermesHome } from "./poll-status.js";
import { readFileParsedCached, readJsonFolderCached } from "./folder-cache.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const readJson = (file) => {
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")) : null;
  } catch {
    return null;
  }
};

const WAITING = {
  LIMIT: "Inspector waiting for the Claude limit to reset. Nothing passes without inspection.",
  NOT_SIGNED_IN: "Inspector cannot start: Claude Code is not signed in on this PC. Sign in once (run `claude` in the Ubuntu terminal and log in). Nothing passes without inspection.",
  ERROR: "Inspector could not finish. Nothing passes without inspection; it will try again.",
};

export function readInspectorHealth(env = process.env) {
  const home = hermesHome(env);
  const dir = path.join(home, "rick-inspections");
  const cfg = readJson(path.join(home, "RICK_INSPECTOR.json")) || {};
  const enabled = cfg.enabled === true;
  const queue = (readJson(path.join(dir, "queue.json"))?.queue || []).map((q) => ({ pr: q.pr, roadmapItem: q.roadmapItem, reason: q.reason, since: q.since, tries: q.tries }));
  let latest = [];
  try {
    latest = readJsonFolderCached(dir, { filter: (n) => /^pr-\d+\.json$/.test(n) })
      .map((row) => row.json?.latest)
      .filter(Boolean)
      .sort((a, b) => String(b.inspectedAt).localeCompare(String(a.inspectedAt)))
      .slice(0, 5)
      .map((v) => ({ pr: v.pr, grade: v.grade, verdict: v.verdict, pattern: v.pattern, inspectedAt: v.inspectedAt }));
  } catch {
    latest = [];
  }
  // The usage log grows for ever (megabytes): its totals are worked out once per change of the file, not on every page.
  const usage = readFileParsedCached(path.join(dir, "usage.jsonl"), (text) => {
    const rows = (text || "").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    return { count: rows.length, tokens: rows.reduce((n, u) => n + (u.tokensIn || 0) + (u.tokensOut || 0), 0), cost: rows.reduce((n, u) => n + (typeof u.costUsd === "number" ? u.costUsd : 0), 0) };
  });
  const tokens = usage.tokens;
  const cost = usage.cost;
  const readiness = readJson(path.join(dir, "readiness.json"));
  const freshness = readJson(path.join(home, "rick-loop-doctor", "code-freshness.json"));
  const waiting = queue[0] ? WAITING[queue[0].reason] || WAITING.ERROR : null;
  return { enabled, queue, latest, inspections: usage.count, tokens, costUsd: Math.round(cost * 100) / 100, waiting, readiness: readiness ? { ready: readiness.ready === true, line: String(readiness.line || ""), checkedAt: readiness.checkedAt } : null, freshness: freshness ? { repo: freshness.repo_checkout_behind_main, tree: freshness.doctor_tree_behind_main, commit: freshness.doctor_tree_commit, checkedAt: freshness.checked_at } : null };
}

export function renderInspectorHealthHtml(i) {
  const status = !i.enabled ? "The Inspector is switched OFF (RICK_INSPECTOR.json). Worker pull requests go to the Supervisor as before." : i.waiting ? esc(i.waiting) : "The Inspector is on. Every worker pull request is inspected before it reaches the Supervisor.";
  const waiting = i.queue.length ? `<p data-health-inspector-queue="1">${esc(i.queue.length)} pull request(s) waiting: ${i.queue.map((q) => `PR ${esc(q.pr)} (${esc(q.reason)}, ${esc(q.tries)} tries)`).join(", ")}</p>` : "";
  const latest = i.latest.length ? `<ul>${i.latest.map((v) => `<li><strong>PR ${esc(v.pr)} ${esc(v.verdict)} ${esc(v.grade)}</strong> ${esc(v.pattern || "")}</li>`).join("")}</ul>` : "<p>No inspections yet.</p>";
  return `<h2>Inspector</h2>
    <p data-health-inspector="1">${status}</p>${waiting}
    ${i.readiness ? `<p data-health-inspector-ready="${i.readiness.ready ? "yes" : "no"}">${esc(i.readiness.line)}</p>` : ""}
    ${i.freshness ? `<p data-health-doctor-code="${String(i.freshness.tree) === "0" && String(i.freshness.repo) === "0" ? "current" : "behind"}">${String(i.freshness.tree) === "0" && String(i.freshness.repo) === "0" ? `Doctor code is current with main (${esc(i.freshness.commit)}).` : `Doctor code is behind main: doctor copy ${esc(i.freshness.tree)} commits, repo checkout ${esc(i.freshness.repo)} commits.`}</p>` : ""}
    <p data-health-inspector-usage="1">${esc(i.inspections)} inspections so far, about ${esc(i.tokens)} tokens of Claude usage${i.costUsd ? `, about $${esc(i.costUsd)} at list prices` : ""}.</p>
    ${latest}`;
}
