/**
 * Android Lint for apps Rick builds (Michael, 2026-12-19: automated error checking per app). Lint catches what the compiler and the
 * unit tests do not: a missing permission, a call that needs a newer Android than the app targets, a layout that cannot work,
 * wrong string formats, unsafe code. It runs in the same box as the build, after a build that worked, on the same copy of the project.
 *
 * Only lint ERRORS (severity Error or Fatal) go back to the model as something to fix; warnings are counted and mentioned, never
 * make a build fail. If Lint's own jars are not in the offline build cache (the box has no network) it is reported as "not run",
 * never as clean.
 */
import fs from "node:fs";
import path from "node:path";
import type { AndroidToolchain } from "./android";

/** The offline cache holds Lint's own libraries only after someone ran lintDebug once with network (see lintAvailable). */
export const ANDROID_LINT_CMD = "gradle --offline :app:lintDebug";
export const LINT_XML = path.join("app", "build", "reports", "lint-results-debug.xml");

export type LintIssue = { id: string; severity: "Fatal" | "Error" | "Warning" | "Informational"; message: string; file: string; line: number };
export type LintResult = { status: "clean" | "errors" | "not_run"; errors: LintIssue[]; warningCount: number; detail: string; seconds: number };

/** Lint's own jars are in the offline Gradle cache (they are not part of the normal build, so someone has to have put them there). */
export function lintAvailable(tool: AndroidToolchain): boolean {
  try {
    return fs.existsSync(path.join(tool.gradleCache, "caches", "modules-2", "files-2.1", "com.android.tools.lint", "lint-gradle"));
  } catch {
    return false;
  }
}

const unescapeXml = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Pure: the issues in a lint-results-debug.xml. */
export function parseLintXml(xml: string): LintIssue[] {
  const out: LintIssue[] = [];
  const re = /<issue\b([^>]*?)(\/>|>([\s\S]*?)<\/issue>)/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const attrs = m[1] ?? "";
    const attr = (n: string) => new RegExp(`\\b${n}="([^"]*)"`).exec(attrs)?.[1];
    const severity = attr("severity");
    if (severity !== "Fatal" && severity !== "Error" && severity !== "Warning" && severity !== "Informational") continue;
    const loc = /<location\b[^>]*?\bfile="([^"]*)"(?:[^>]*?\bline="(\d+)")?/.exec(m[3] ?? "");
    out.push({ id: attr("id") ?? "?", severity, message: unescapeXml(attr("message") ?? "").slice(0, 300), file: unescapeXml(loc?.[1] ?? "").replace(/^\/.*?\/(app\/(?:src|build)\/)/, "$1"), line: Number(loc?.[2] ?? 0) });
  }
  return out;
}

export function lintResultFrom(xml: string | null, seconds: number, notRunWhy = ""): LintResult {
  if (xml === null) return { status: "not_run", errors: [], warningCount: 0, detail: notRunWhy || "Lint produced no report", seconds };
  const issues = parseLintXml(xml);
  const errors = issues.filter((i) => i.severity === "Fatal" || i.severity === "Error");
  const warningCount = issues.length - errors.length;
  return { status: errors.length ? "errors" : "clean", errors, warningCount, detail: errors.length ? `${errors.length} error${errors.length === 1 ? "" : "s"}` : "no errors", seconds };
}

/** What the model is told: each error with its place, so the repair turn can go straight to it. */
export function lintFailureText(l: LintResult): string {
  const lines = l.errors.slice(0, 12).map((e) => `- ${e.file}${e.line ? `:${e.line}` : ""}: ${e.message} [${e.id}]`);
  return `Android Lint found ${l.errors.length} error${l.errors.length === 1 ? "" : "s"} in the app (the app compiles, but these are real defects):\n${lines.join("\n")}\nFix each one. Do not turn lint off or add suppressions just to hide it.`;
}

/** One line for the chat report. */
export function lintNote(l: LintResult | null | undefined): string {
  if (!l) return "";
  if (l.status === "not_run") return ` Lint: not run (${l.detail}).`;
  const w = l.warningCount ? `, ${l.warningCount} warning${l.warningCount === 1 ? "" : "s"}` : "";
  return l.status === "clean" ? ` Lint: no errors${w}.` : ` Lint FOUND ${l.detail}${w}.`;
}
