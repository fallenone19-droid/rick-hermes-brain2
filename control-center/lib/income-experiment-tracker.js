/**
 * Income experiments — durable SQLite + optional vault skill-note append.
 */
import fs from "node:fs";
import path from "node:path";
import { getDbInternal, getSchemaVersion, withUserStateTransaction } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";
import {
  appendDecisionToSkillMarkdown,
  computeCheckOn,
  formatDecisionLogEntry,
  isCheckDue,
  normalizeAvenue,
  normalizeDecision,
  normalizeKind,
  skillNoteRelForAvenue,
} from "./income-experiment-core.js";

export {
  CHECK_DAYS_BY_KIND,
  EXPERIMENT_DECISIONS,
  EXPERIMENT_KINDS,
  computeCheckOn,
  isCheckDue,
  skillNoteRelForAvenue,
} from "./income-experiment-core.js";

function ensure() {
  if (getSchemaVersion() < 11) throw new Error("INCOME_EXPERIMENT_SCHEMA_REQUIRED");
}

function rowToExperiment(r) {
  if (!r) return null;
  return {
    experimentId: r.experiment_id,
    kind: r.kind,
    title: r.title,
    avenue: r.avenue,
    refUrl: r.ref_url,
    startedOn: r.started_on,
    checkOn: r.check_on,
    status: r.status,
    decision: r.decision,
    decisionNotes: r.decision_notes,
    decidedAt: r.decided_at,
    metricsJson: r.metrics_json,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function defaultVaultRoot(env = process.env) {
  return env.RICK_VAULT || "/mnt/c/Users/falle/OneDrive/Desktop/RickVault";
}

export function skillNoteAbsPath(avenue, env = process.env) {
  const rel = skillNoteRelForAvenue(avenue);
  return path.join(defaultVaultRoot(env), "07 Knowledge", "Skills", rel);
}

export function listIncomeExperiments({ status } = {}) {
  ensure();
  if (status) {
    return getDbInternal()
      .prepare(
        "SELECT * FROM income_experiments WHERE status = ? ORDER BY check_on ASC, created_at ASC",
      )
      .all(status)
      .map(rowToExperiment);
  }
  return getDbInternal()
    .prepare("SELECT * FROM income_experiments ORDER BY check_on ASC, created_at ASC")
    .all()
    .map(rowToExperiment);
}

export function getIncomeExperiment(experimentId) {
  ensure();
  return rowToExperiment(
    getDbInternal()
      .prepare("SELECT * FROM income_experiments WHERE experiment_id = ?")
      .get(experimentId),
  );
}

export function createIncomeExperiment(input) {
  ensure();
  const kind = normalizeKind(input.kind);
  const title = String(input.title || "").trim();
  if (!title) throw new Error("title required");
  const avenue = normalizeAvenue(input.avenue);
  const startedOn = String(input.startedOn || input.started_on || "")
    .trim()
    .slice(0, 10);
  const checkOnRaw = input.checkOn || input.check_on;
  const checkOn =
    checkOnRaw && /^\d{4}-\d{2}-\d{2}$/.test(String(checkOnRaw).slice(0, 10))
      ? String(checkOnRaw).slice(0, 10)
      : computeCheckOn(startedOn, kind);
  const refUrl = input.refUrl || input.ref_url ? String(input.refUrl || input.ref_url).trim() : null;
  const experimentId = newId("iex");
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO income_experiments
       (experiment_id, kind, title, avenue, ref_url, started_on, check_on, status,
        decision, decision_notes, decided_at, metrics_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NULL, NULL, NULL, NULL, ?, ?)`,
    )
    .run(experimentId, kind, title, avenue, refUrl, startedOn, checkOn, now, now);
  recordActivity({
    kind: "income_experiment_created",
    summary: `Experiment tracked: ${title} (${kind}, check ${checkOn})`,
    detail_json: JSON.stringify({ experimentId, avenue, checkOn }),
  });
  return getIncomeExperiment(experimentId);
}

export function listDueIncomeExperiments(today = new Date().toISOString().slice(0, 10)) {
  ensure();
  const rows = getDbInternal()
    .prepare("SELECT * FROM income_experiments WHERE status = 'ACTIVE' ORDER BY check_on ASC")
    .all();
  return rows.map(rowToExperiment).filter((exp) => isCheckDue(exp.checkOn, today));
}

function writeSkillNoteDecision(exp, decision, notes, env = process.env) {
  const file = skillNoteAbsPath(exp.avenue, env);
  const entry = formatDecisionLogEntry(
    {
      title: exp.title,
      kind: exp.kind,
      check_on: exp.checkOn,
      started_on: exp.startedOn,
      ref_url: exp.refUrl,
    },
    decision,
    notes,
  );
  let existing = "";
  try {
    if (fs.existsSync(file)) existing = fs.readFileSync(file, "utf8");
  } catch {
    existing = "";
  }
  const next = appendDecisionToSkillMarkdown(existing, entry);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next, "utf8");
  return { path: file, wrote: true };
}

export function recordIncomeExperimentDecision(
  experimentId,
  decision,
  notes = "",
  opts = {},
) {
  ensure();
  const d = normalizeDecision(decision);
  const exp = getIncomeExperiment(experimentId);
  if (!exp) throw new Error("experiment not found");
  if (exp.status !== "ACTIVE") throw new Error("experiment already decided");
  const today = (opts.today || new Date().toISOString()).slice(0, 10);
  if (!isCheckDue(exp.checkOn, today) && !opts.allowEarly) {
    throw new Error(`check date not reached (${exp.checkOn})`);
  }
  const now = new Date().toISOString();
  const status = d === "kill" ? "KILLED" : "DECIDED";
  const noteText = String(notes || "").trim();
  let skillWrite = { path: skillNoteAbsPath(exp.avenue, opts.env), wrote: false };
  return withUserStateTransaction(() => {
    getDbInternal()
      .prepare(
        `UPDATE income_experiments
         SET status = ?, decision = ?, decision_notes = ?, decided_at = ?, updated_at = ?
         WHERE experiment_id = ?`,
      )
      .run(status, d, noteText || null, now, now, experimentId);
    if (opts.writeSkillNote !== false) {
      try {
        skillWrite = writeSkillNoteDecision(exp, d, noteText, opts.env);
      } catch {
        skillWrite = { ...skillWrite, wrote: false };
      }
    }
    recordActivity({
      kind: "income_experiment_decided",
      summary: `Experiment ${d}: ${exp.title}`,
      detail_json: JSON.stringify({ experimentId, decision: d, skillNote: skillWrite.path }),
    });
    return { experiment: getIncomeExperiment(experimentId), skillWrite };
  });
}
