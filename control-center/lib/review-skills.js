/**
 * Review skills: pasted into the chat's instructions when a message asks to review code for something malicious,
 * a virus, a backdoor, or a security problem. Tells Morty to scan first, then judge each hit and fix the sink.
 * Advice only, nothing refused. REVIEW_SKILLS=0 turns it off. Files: skills/security/*.md.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "security");
const MAX_CHARS = 6000;

const REVIEW = /\b(malicious|malware|virus|backdoor|trojan|exfiltrat|security review|vulnerab|exploit|is this (code |file )?safe|suspicious code|audit|compromis|spyware|keylogger)\b/i;

export function looksLikeReview(text) {
  return REVIEW.test(String(text || ""));
}

export function reviewSkillsBlock(text, { dir = DIR, env = process.env, force = false } = {}) {
  if (env.REVIEW_SKILLS === "0") return "";
  if (!force && !looksLikeReview(text)) return "";
  let skills = [];
  try {
    skills = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort().map((f) => fs.readFileSync(path.join(dir, f), "utf8").trim()).filter(Boolean);
  } catch { return ""; }
  if (!skills.length) return "";
  const body = skills.join("\n\n");
  return `SECURITY REVIEW SKILLS (how to catch hidden bad code; follow them and use scan_code):\n\n${body.length > MAX_CHARS ? body.slice(0, MAX_CHARS) : body}`;
}
