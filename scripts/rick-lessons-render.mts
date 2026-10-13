/**
 * Validates lessons/LESSONS.json and writes lessons/LESSONS.md. With --check it only compares.
 *   tsx scripts/rick-lessons-render.mts [--check] [--copy-to <folder>]
 */
import fs from "node:fs";
import path from "node:path";
import { lessonsPath, renderLessonsMarkdown, validateLessons, type Lesson } from "../src/lib/rick-lessons/lessons";

const file = lessonsPath(path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."));
const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
const problems = validateLessons(parsed.lessons);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
const md = renderLessonsMarkdown(parsed.lessons as Lesson[]);
const mdFile = path.join(path.dirname(file), "LESSONS.md");
if (process.argv.includes("--check")) {
  const same = fs.existsSync(mdFile) && fs.readFileSync(mdFile, "utf8") === md;
  console.log(same ? "LESSONS_MD=CURRENT" : "LESSONS_MD=STALE");
  process.exit(same ? 0 : 1);
}
fs.writeFileSync(mdFile, md);
const copy = process.argv[process.argv.indexOf("--copy-to") + 1];
if (process.argv.includes("--copy-to") && copy) {
  fs.mkdirSync(copy, { recursive: true });
  fs.copyFileSync(file, path.join(copy, "LESSONS.json"));
  fs.copyFileSync(mdFile, path.join(copy, "LESSONS.md"));
}
console.log(`LESSONS=${parsed.lessons.length} written`);
