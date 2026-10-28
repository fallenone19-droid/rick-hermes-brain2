#!/usr/bin/env -S npx tsx
/**
 * Checks a website folder against the website-build rubric: real copy, phone and desktop screenshots, no sideways scroll, text and tap sizes, titles and links, console errors, and
 * Lighthouse scores on phone and desktop.
 *   npx tsx scripts/rick-site-check.mts <site folder> [--out <report folder>] [--pages index.html,about.html] [--no-lighthouse] [--no-browser]
 * Prints SITE_CHECK=A-ready|B-ready|FAIL and every line with its evidence; exits 1 on FAIL. Needs the tools in rick/toolkit/site-check (README there).
 */
import path from "node:path";
import { runSiteCheck } from "../src/lib/rick-site-check/runner";

const argv = process.argv.slice(2);
const arg = (n: string) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};
const dir = argv.find((a) => !a.startsWith("--") && argv[argv.indexOf(a) - 1] !== "--out" && argv[argv.indexOf(a) - 1] !== "--pages");
if (!dir) {
  console.log("SITE_CHECK=FAIL give the site folder (usage: rick-site-check.mts <folder> [--out <folder>])");
  process.exit(1);
}
const out = path.resolve(arg("--out") || path.join(process.cwd(), "rick", "toolkit", "site-check", "reports", path.basename(path.resolve(dir))));
try {
  const r = await runSiteCheck({ dir: path.resolve(dir), outDir: out, pages: arg("--pages")?.split(",").filter(Boolean), lighthouse: !argv.includes("--no-lighthouse"), browser: !argv.includes("--no-browser") });
  for (const l of r.grade.lines) console.log(`${l.status.toUpperCase().padEnd(6)} ${l.id}: ${l.evidence}`);
  console.log(`SITE_CHECK=${r.grade.grade} report=${path.join(out, "site-check.md")}`);
  process.exit(r.grade.grade === "FAIL" ? 1 : 0);
} catch (error) {
  console.log(`SITE_CHECK=FAIL ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`);
  process.exit(1);
}
