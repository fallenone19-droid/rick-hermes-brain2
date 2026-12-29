/**
 * Design memory (Design Intelligence Engine item 3, Michael, 2026-12-29): every delivery that graded A or B leaves a
 * learned entry — what was asked, the design system choices that worked, which concept won with what grades, the
 * screens' shape — written as a knowledge-base section under <data>/design-memory/learned.md. The design knowledge
 * base indexes that folder beside skills/design-kb, so the next similar request retrieves "what worked last time"
 * the same way it retrieves a principle, and design_lookup finds it too.
 *
 * Kept outside the code folders on purpose: Rick's runtime is a git checkout, and learned knowledge is data.
 * Nothing here can fail a delivery: every entry point swallows its errors. DESIGN_MEMORY=0 turns it off.
 */
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./env.js";

export const memoryEnabled = (env = process.env) => String(env.DESIGN_MEMORY ?? "1") !== "0";
export const designMemoryDir = (env = process.env) => path.join(env.CONTROL_CENTER_DATA_DIR ? path.resolve(env.CONTROL_CENTER_DATA_DIR) : dataDir(), "design-memory");
export const learnedFile = (env = process.env) => path.join(designMemoryDir(env), "learned.md");

/** The choices line from a generated tokens.css header: { category, mood, theme, density, hue } or null. */
export function readSystemChoices(folder) {
  try {
    const head = fs.readFileSync(path.join(folder, "design", "tokens.css"), "utf8").slice(0, 400);
    const m = /category ([\w-]+), mood (\w+), theme (\w+), density (\w+), hue (\d+)/.exec(head);
    return m ? { category: m[1], mood: m[2], theme: m[3], density: m[4], hue: Number(m[5]) } : null;
  } catch { return null; }
}
const choicesLine = (c) => (c ? `${c.category} · ${c.mood} · ${c.theme} · ${c.density} · hue ${c.hue}` : "");

/** What the verified line says: grade, reference, concepts [{name, grade}], inspector, tests. */
export function parseVerified(verified = "") {
  const v = String(verified || "");
  const design = /design ([A-F]) vs ([^·]+?)(?: ·|$)/.exec(v);
  const inspector = /Inspector ([A-F])/.exec(v);
  const concepts = [];
  const cm = /concepts tried \(([^)]*)\)/.exec(v);
  if (cm) for (const part of cm[1].split(",")) { const m = /^\s*(\S+)\s+([A-F?])\s*$/.exec(part); if (m) concepts.push({ name: m[1], grade: m[2] }); }
  return { grade: design?.[1] || "", ref: (design?.[2] || "").trim(), inspector: inspector?.[1] || "", tests: /tests passed/.test(v), concepts };
}

/** Which concept the app was built from: the one whose design system matches the app's (or the best-graded one). */
export function winningConcept(folder, concepts, appChoices) {
  let byMatch = "";
  for (const c of concepts) {
    const cc = readSystemChoices(path.join(folder, "concepts", c.name));
    if (cc && appChoices && cc.mood === appChoices.mood && cc.theme === appChoices.theme && cc.hue === appChoices.hue && cc.density === appChoices.density) { byMatch = c.name; break; }
  }
  if (byMatch) return byMatch;
  const order = "ABCDEF";
  const best = [...concepts].filter((c) => order.includes(c.grade)).sort((a, b) => order.indexOf(a.grade) - order.indexOf(b.grade))[0];
  return best ? best.name : "";
}

/** The screens' shape from index.html: which system components the page used (so the memory says what the layout was). */
export function pageShape(folder) {
  try {
    const html = fs.readFileSync(path.join(folder, "index.html"), "utf8");
    const has = (re) => re.test(html);
    const parts = [];
    if (has(/class="[^"]*\bshell\b/)) parts.push("sidebar shell (.shell)");
    else if (has(/class="[^"]*\btopbar\b/)) parts.push("top bar + page (.topbar/.page)");
    if (has(/class="[^"]*\bkpis?\b/)) parts.push("KPI tiles");
    if (has(/class="[^"]*\btbl\b/)) parts.push("table that becomes cards on phones (.tbl)");
    if (has(/class="[^"]*\blist\b/)) parts.push("list rows (.list)");
    if (has(/class="[^"]*\btoolbar\b/)) parts.push("search + filter toolbar");
    if (has(/class="[^"]*\bseg\b/)) parts.push("segmented filter");
    if (has(/<dialog\b|class="[^"]*\bdlg\b/)) parts.push("dialog form");
    else if (has(/<form\b/)) parts.push("inline form");
    if (has(/class="[^"]*\btabs\b/)) parts.push("phone tab bar");
    if (has(/class="[^"]*\bempty\b/)) parts.push("empty state");
    return parts.join(", ");
  } catch { return ""; }
}

const words = (s) => [...new Set(String(s || "").toLowerCase().match(/[a-z][a-z-]{3,}/g) || [])];
const STOP = new Set(["build", "make", "create", "need", "needs", "with", "that", "this", "when", "done", "checked", "deliver", "look", "like", "professional", "software", "company", "made", "work", "phone", "folder", "must", "have", "from", "into", "your", "their", "there", "sample", "three", "numbers", "form", "view", "list", "page", "pages", "also", "then", "them", "they", "will", "would", "should", "could", "each", "which", "what", "where", "some", "more", "most", "very", "just", "only"]);
/** Tags for retrieval: the request's domain words + the choices. */
export function memoryTags(userText, title, choices) {
  const t = words(`${title} ${userText}`).filter((w) => !STOP.has(w) && !/^\/|tmp|home|scratch/.test(w)).slice(0, 12);
  return ["learned", "delivery", ...t, ...(choices ? [choices.category, choices.mood, choices.theme, choices.density] : [])].filter(Boolean);
}

/** Build the entry text. Exported for tests. */
export function buildEntry({ folder, title, userText, verified, kind = "web", now = new Date() } = {}) {
  const v = parseVerified(verified);
  const choices = readSystemChoices(folder);
  const won = v.concepts.length ? winningConcept(folder, v.concepts, choices) : "";
  const shape = pageShape(folder);
  const name = String(title || path.basename(folder || "app")).replace(/[#\n]/g, " ").trim().slice(0, 60) || "App";
  const req = String(userText || "").replace(/\s+/g, " ").replace(/\/[\w./-]{12,}/g, "<folder>").trim().slice(0, 240);
  const lines = [
    `## Learned: ${name} — ${v.grade ? `design ${v.grade}` : "delivered"}${v.ref ? ` vs ${v.ref}` : ""} (${now.toISOString().slice(0, 10)})`,
    `tags: ${memoryTags(userText, name, choices).join(", ")}`,
    `A real ${kind} delivery that passed the gate. Reuse what worked; do not copy the data.`,
    req ? `- Request: "${req}${String(userText || "").length > 240 ? "…" : ""}"` : "",
    choices ? `- Design system that worked: ${choicesLine(choices)} (make_design_system with these choices gives the same look).` : "",
    v.concepts.length ? `- Concepts tried: ${v.concepts.map((c) => `${c.name} ${c.grade}`).join(", ")}${won ? ` → built from ${won}` : ""}.` : "",
    shape ? `- Screen shape: ${shape}.` : "",
    `- Grades: ${[v.grade ? `design ${v.grade}` : "", v.inspector ? `Inspector ${v.inspector}` : "", v.tests ? "tests passed" : ""].filter(Boolean).join(", ") || "delivered"}.`,
    folder ? `- Folder: ${folder}` : "",
  ].filter(Boolean);
  return { text: lines.join("\n"), grade: v.grade, choices, won, shape };
}

/**
 * Remember a delivery. Only A/B designs (or deliveries with no design check at all are skipped). Returns
 * { saved: boolean, why, file } and never throws.
 */
export function recordDesignMemory({ folder, title, userText, verified, kind = "web" } = {}, { env = process.env, now = () => new Date() } = {}) {
  try {
    if (!memoryEnabled(env)) return { saved: false, why: "off" };
    if (kind !== "web") return { saved: false, why: `kind ${kind}` };
    const v = parseVerified(verified);
    if (!/^[AB]$/.test(v.grade)) return { saved: false, why: v.grade ? `design ${v.grade}` : "no design grade" };
    const e = buildEntry({ folder, title, userText, verified, kind, now: now() });
    const file = learnedFile(env);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const existing = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "# Learned designs (written by the delivery step; one section per A/B delivery)\n";
    // the same folder delivered again replaces its earlier entry (a new version, not a new lesson)
    const cleaned = folder ? existing.replace(new RegExp(`\\n## Learned:[^\\n]*\\n(?:(?!\\n## )[\\s\\S])*?- Folder: ${folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n?`, "g"), "\n") : existing;
    fs.writeFileSync(file, `${cleaned.trimEnd()}\n\n${e.text}\n`);
    return { saved: true, file, grade: e.grade, won: e.won };
  } catch (err) {
    return { saved: false, why: String(err?.message || err).slice(0, 120) };
  }
}

/** How many learned entries exist (for the closing line / tests). */
export function learnedCount(env = process.env) {
  try { return (fs.readFileSync(learnedFile(env), "utf8").match(/^## Learned:/gm) || []).length; } catch { return 0; }
}
