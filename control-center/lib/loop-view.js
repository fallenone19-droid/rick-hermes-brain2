/**
 * Plain-English Loop v2 status for Command Center pages.
 * Source of truth is the reconciler mirror, the gate store, and the land journal.
 */
import fs from "node:fs";
import path from "node:path";
import { escapeHtml } from "./html.js";
import { readJsonFolderCached } from "./folder-cache.js";

const MIRROR =
  process.env.RICK_LINUX_MIRROR ||
  "/mnt/c/Users/falle/AppData/Local/hermes/rick-linux-mirror";
const GATES =
  process.env.RICK_DISCORD_HUMAN_GATE_DIR ||
  "/mnt/c/Users/falle/AppData/Local/hermes/rick-discord-human-gates";
const LANDS =
  process.env.RICK_LANDS_PATH ||
  "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/09 History/Lands.md";

export function plainName(item) {
  const raw = String(item || "").trim();
  if (!raw) return "Unknown work";
  const stripped = raw.replace(/^(cc|rick|phone)-/, "").replace(/-/g, " ");
  return stripped.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

function lastLand() {
  try {
    const text = fs.readFileSync(LANDS, "utf8");
    const lines = text.split(/\n/).filter((line) => /PR \d+/.test(line));
    const last = lines[lines.length - 1] || "";
    const pr = last.match(/PR (\d+)/);
    const when = last.match(/^-\s*(\S+)/);
    return {
      pr: pr ? pr[1] : null,
      when: when ? when[1].replace(/Z$/, "Z") : null,
      line: last.replace(/^- /, ""),
    };
  } catch {
    return { pr: null, when: null, line: "" };
  }
}

function waitingGates() {
  try {
    // The whole gate folder, from the shared cache (every page used to re-read all ~300 files here).
    return readJsonFolderCached(GATES)
      .map((row) => row.json)
      .filter((gate) => gate && gate.status === "PENDING")
      .map((gate) => ({
        status: String(gate.status),
        pr: gate.pr_number || gate.pr || null,
        title: plainName(gate.roadmap_item || gate.title || "Approval"),
      }));
  } catch {
    return [];
  }
}

export function readLoopView() {
  const snap = readJson(path.join(MIRROR, "SNAPSHOT.json"));
  const tasks = Array.isArray(snap?.tasks) ? snap.tasks : [];
  const jobs = Array.isArray(snap?.jobs) ? snap.jobs : [];
  const agents = Array.isArray(snap?.agents) ? snap.agents : [];
  const running =
    agents.find((agent) => agent.status === "RUNNING") ||
    jobs.find((job) => job.state === "RUNNING") ||
    null;
  const ready = tasks
    .filter((task) => task.state === "READY")
    .sort((a, b) => Number(a.priority) - Number(b.priority));
  const gates = waitingGates();
  const land = lastLand();
  const workerRunning = Boolean(running);
  const gateWaiting = gates.some((gate) => gate.status === "PENDING");
  const queueEmpty = !workerRunning && ready.length === 0 && !gateWaiting;
  let invariant = "The queue is empty.";
  if (workerRunning) invariant = "A worker is running.";
  else if (gateWaiting) invariant = "A gate is waiting for you.";
  else if (ready.length) invariant = "Work is queued and no worker is running.";
  return {
    available: Boolean(snap),
    writtenAt: snap?.written_at || null,
    workerName: running ? plainName(running.roadmap_item) : null,
    workerJob: running?.job_id || running?.worker_job_id || null,
    queueHead: ready[0] ? plainName(ready[0].roadmap_item) : null,
    queueNext: ready.slice(0, 3).map((task) => plainName(task.roadmap_item)),
    lastPr: land.pr,
    lastWhen: land.when,
    gates,
    invariant,
    queueEmpty,
    origin: snap?.origin_main ? String(snap.origin_main).slice(0, 12) : null,
  };
}

export function detailsBlock(summary, html) {
  return `<details class="plain-details"><summary>${escapeHtml(summary)}</summary>${html}</details>`;
}

export function renderLoopSummaryHtml() {
  const view = readLoopView();
  if (!view.available) {
    return `<section class="dash-card"><h2>Loop</h2><p>The reconciler snapshot is not on this machine yet.</p></section>`;
  }
  const gateText = view.gates.length
    ? view.gates
        .map((gate) => `${gate.title}${gate.pr ? ` (pull request ${gate.pr})` : ""}`)
        .join(", ")
    : "None";
  return `<section class="dash-card" data-loop-view="1">
    <h2>Loop</h2>
    <p class="card-line"><span>Right now</span><strong>${escapeHtml(view.invariant)}</strong></p>
    <p class="card-line"><span>Worker</span><strong>${escapeHtml(view.workerName || "None")}</strong></p>
    <p class="card-line"><span>Up next</span><strong>${escapeHtml(view.queueHead || "Nothing queued")}</strong></p>
    <p class="card-line"><span>Last land</span><strong>${view.lastPr ? `Pull request ${escapeHtml(view.lastPr)}` : "Unknown"}</strong></p>
    <p class="card-line"><span>Waiting on you</span><strong>${escapeHtml(gateText)}</strong></p>
    ${detailsBlock(
      "Details",
      `<p class="note">Updated ${escapeHtml(view.writtenAt || "—")}. Main ${escapeHtml(view.origin || "—")}. Job ${escapeHtml(view.workerJob || "—")}.</p>`,
    )}
  </section>`;
}
