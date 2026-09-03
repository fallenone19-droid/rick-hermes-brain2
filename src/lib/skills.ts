import fs from "node:fs/promises";
import path from "node:path";
import type { SkillSummary } from "@/lib/types";

const SKILLS_ROOT = path.join(process.cwd(), ".hermes", "skills");

export async function listSkills(): Promise<SkillSummary[]> {
  const skills: SkillSummary[] = [];

  async function walk(dir: string, category: string) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const entryName = String(entry.name);
      const skillDir = path.join(dir, entryName);
      const skillMd = path.join(skillDir, "SKILL.md");
      try {
        const raw = await fs.readFile(skillMd, "utf8");
        const name = extractFrontmatter(raw, "name") ?? entryName;
        const description =
          extractFrontmatter(raw, "description") ??
          firstParagraph(raw) ??
          "Hermes skill";
        skills.push({
          id: entryName,
          name,
          description,
          path: path.relative(process.cwd(), skillMd),
          category: category || "general",
        });
      } catch {
        await walk(skillDir, entryName);
      }
    }
  }

  await walk(SKILLS_ROOT, "");
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

export async function readSkill(skillId: string): Promise<string> {
  const matches = await findSkillFiles(skillId);
  if (matches.length === 0) {
    throw new Error(`Skill not found: ${skillId}`);
  }
  return fs.readFile(matches[0], "utf8");
}

async function findSkillFiles(skillId: string): Promise<string[]> {
  const found: string[] = [];

  async function walk(dir: string) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const entryName = String(entry.name);
      const next = path.join(dir, entryName);
      if (entryName === skillId) {
        const skillMd = path.join(next, "SKILL.md");
        try {
          await fs.access(skillMd);
          found.push(skillMd);
        } catch {
          /* continue */
        }
      }
      await walk(next);
    }
  }

  await walk(SKILLS_ROOT);
  return found;
}

function extractFrontmatter(raw: string, key: string): string | null {
  if (!raw.startsWith("---")) return null;
  const end = raw.indexOf("---", 3);
  if (end < 0) return null;
  const block = raw.slice(3, end);
  const line = block
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith(`${key}:`));
  if (!line) return null;
  return line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "");
}

function firstParagraph(raw: string): string | null {
  const body = raw.replace(/^---[\s\S]*?---\s*/, "");
  const para = body
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#") && !l.startsWith("```"));
  return para ?? null;
}

export function skillsRootPath() {
  return SKILLS_ROOT;
}
