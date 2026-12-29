/**
 * Fine-tuning data collection (Design Intelligence Engine item 5, Michael, 2026-12-29). Every delivery — good or
 * bad — appends one JSON line to <data>/training/design-deliveries.jsonl: the request, the design-system choices,
 * the concepts and the winner, the grades (design check, Inspector, tests), the lint facts from the source, and the
 * app's own files (capped). Positives and negatives both matter for training; the grade is the label.
 *
 * Nothing here can fail a delivery (errors are swallowed). DESIGN_TRAINING=0 turns it off. Secrets never go in:
 * .env-style files are not read, and the file list is the app's pages, styles, scripts and tests only.
 */
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./env.js";
import { lintSources } from "./design-lint.js";
import { conceptsOnDisk, isFollowUp, pageShape, parseVerified, planRequestFor, readSystemChoices, winningConcept } from "./design-memory.js";

export const trainingEnabled = (env = process.env) => String(env.DESIGN_TRAINING ?? "1") !== "0";
export const trainingFile = (env = process.env) => path.join(env.CONTROL_CENTER_DATA_DIR ? path.resolve(env.CONTROL_CENTER_DATA_DIR) : dataDir(), "training", "design-deliveries.jsonl");

const FILE_CAP = 40_000;
const KEEP = /^(index\.html|styles?\.css|app\.css|app\.js|main\.js|[\w-]+\.test\.js|server\.js|package\.json|README\.md)$/i;

/** The app's own files (not design/, not concepts/, not node_modules), capped per file and in count. */
export function collectFiles(folder, { cap = FILE_CAP, max = 12 } = {}) {
  const out = {};
  const walk = (dir, rel, depth) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of names) {
      if (Object.keys(out).length >= max) return;
      if (e.isDirectory()) { if (depth < 2 && /^(public|src|test|tests)$/.test(e.name)) walk(path.join(dir, e.name), `${rel}${e.name}/`, depth + 1); continue; }
      if (!e.isFile() || !KEEP.test(e.name)) continue;
      try { const text = fs.readFileSync(path.join(dir, e.name), "utf8"); out[`${rel}${e.name}`] = text.length > cap ? `${text.slice(0, cap)}\n/* …truncated (${text.length} chars) */` : text; } catch { /* unreadable: skip */ }
    }
  };
  walk(folder, "", 0);
  return out;
}

/** Build the record. Exported for tests. */
export function buildRecord({ folder, title, userText, verified, kind = "web", who = "", now = new Date(), env = process.env } = {}) {
  const v = parseVerified(verified);
  const choices = readSystemChoices(folder);
  const planReq = folder ? planRequestFor(folder, env) : "";
  const followUp = isFollowUp(userText);
  if (planReq && (followUp || !userText)) userText = planReq;
  if (!v.concepts.length) v.concepts = conceptsOnDisk(folder);
  const won = v.concepts.length ? winningConcept(folder, v.concepts, choices) : "";
  const src = lintSources(folder);
  const concepts = v.concepts.map((c) => { const dir = path.join(folder, "concepts", c.name); let html = ""; try { html = fs.readFileSync(path.join(dir, "index.html"), "utf8").slice(0, FILE_CAP); } catch { /* none */ } return { name: c.name, grade: c.grade, choices: readSystemChoices(dir), html }; });
  return {
    at: now.toISOString(),
    who,
    kind,
    title: String(title || path.basename(folder || "app")).slice(0, 80),
    request: String(userText || "").slice(0, 2000),
    followUp,
    label: { design: v.grade, reference: v.ref, inspector: v.inspector, tests: v.tests, accepted: /^[AB]$/.test(v.grade) && v.inspector !== "C" && v.inspector !== "D" && v.inspector !== "F" },
    system: choices,
    concepts,
    winner: won,
    shape: pageShape(folder),
    lint: { system: !!src.system, rawColours: src.rawColours, redefined: src.redefined, notLinked: src.notLinked, inlineColours: src.inlineColours },
    files: collectFiles(folder),
  };
}

/** Append one line. Never throws. Returns { saved, file, bytes } or { saved: false, why }. */
export function recordTrainingExample(input = {}, { env = process.env, now = () => new Date() } = {}) {
  try {
    if (!trainingEnabled(env)) return { saved: false, why: "off" };
    if (!input.folder) return { saved: false, why: "no folder" };
    const rec = buildRecord({ ...input, now: now(), env });
    const file = trainingFile(env);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const line = `${JSON.stringify(rec)}\n`;
    fs.appendFileSync(file, line);
    return { saved: true, file, bytes: line.length, accepted: rec.label.accepted };
  } catch (e) {
    return { saved: false, why: String(e?.message || e).slice(0, 120) };
  }
}

/** Count lines + accepted (for a status line / tests). */
export function trainingStats(env = process.env) {
  try {
    const lines = fs.readFileSync(trainingFile(env), "utf8").split("\n").filter(Boolean);
    let accepted = 0;
    for (const l of lines) { try { if (JSON.parse(l).label?.accepted) accepted++; } catch { /* a bad line counts as nothing */ } }
    return { total: lines.length, accepted };
  } catch { return { total: 0, accepted: 0 }; }
}
