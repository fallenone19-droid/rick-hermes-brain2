/**
 * Build skills: short how-to notes (skills/build/*.md) pasted into the chat's instructions when a message asks to build
 * or change software, so the model starts from the habits that prevent the usual misses (exact wording and number
 * formats, state that stays applied, edges and end states, small edits). They are advice, never a refusal or a limit.
 * BUILD_SKILLS=0 turns them off. The files are plain text: edit or add one and the next message uses it.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { designKbBlock } from "./design-kb.js";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "build");
const MAX_CHARS = 32000; // 6000 → 12000 (six layers) → 24000 (design examples, 12-28) → 32000 (skills 10+11, 12-29); still small in Muse's 128k window
// `{{SKILLS_DIR}}` in a skill file becomes the absolute skills folder (readBuildSkills), so a skill can point at
// skills/design-gallery/*.html for look_at_page / read_file in whichever runtime it lives.

const BUILD_WORDS = /\b(build|make|create|write|code|develop|implement|add|change|fix|update|improve|redo|rework|extend)\b/i;
const THING_WORDS = /\b(app|apps|page|pages|site|website|web ?page|game|tool|program|script|calculator|form|dashboard|button|feature|html|css|javascript|js|saas|api|bot|tracker|list|table|board|ui|screen|file|index\.html)\b/i;

/** True when the message asks to build or change software. Loose on purpose: a wrong yes costs a few lines of advice. */
export function looksLikeBuild(text) {
  const t = String(text || "");
  return BUILD_WORDS.test(t) && THING_WORDS.test(t);
}

export function readBuildSkills(dir = DIR) {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort()
      .map((f) => fs.readFileSync(path.join(dir, f), "utf8").trim().replaceAll("{{SKILLS_DIR}}", path.dirname(dir)))
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** The instructions block for this message, or "" (not a build, switched off, or no skill files). */
export function buildSkillsBlock(text, { dir = DIR, env = process.env, force = false } = {}) {
  if (env.BUILD_SKILLS === "0") return "";
  if (!force && !looksLikeBuild(text)) return "";
  const skills = readBuildSkills(dir);
  if (!skills.length) return "";
  const body = skills.join("\n\n");
  const block = `BUILD SKILLS (how to get a build right the first time; follow them while you write the code):\n\n${body.length > MAX_CHARS ? body.slice(0, MAX_CHARS) : body}`;
  // the design knowledge base (2026-12-29): the entries that fit this request, retrieved, not the whole base
  let kb = "";
  try { kb = designKbBlock(text, { env }); } catch { kb = ""; }
  return kb ? `${block}\n\n${kb}` : block;
}
