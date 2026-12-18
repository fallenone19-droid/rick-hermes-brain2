import type { AcceptanceCase } from "../rick-job-builder/acceptance";

/**
 * A benchmark task (Michael, 2026-12-18): one request, in the words a person would use plus the exact names the hidden checks
 * rely on, a REFERENCE solution (proves the check can pass), and a hidden oracle the model never sees.
 *   js     : hidden node test file run against `solution.js`
 *   kotlin : hidden JUnit4 test class run against the model's `.kt` files, compiled with the real Kotlin compiler (no Gradle, no network)
 *   web    : hidden browser cases replayed on the model's `index.html`
 */
export type BenchmarkTask = {
  id: string;
  group: "web" | "js" | "kotlin" | "android";
  title: string;
  prompt: string;
  /** Optional second request sent to the SAME project after the first build (a follow-up change); the hidden check covers both. */
  followUp?: string;
  /** Tier 1 = small well-specified tasks, tier 2 = multi-feature apps and follow-up changes, tier 3 = Android apps (must build an APK; hidden JUnit checks the logic). */
  tier?: 1 | 2 | 3;
  reference: Record<string, string>;
  oracle:
    | { kind: "js"; testFile: string }
    | { kind: "kotlin"; testClass: string; testSource: string }
    | { kind: "web"; cases: AcceptanceCase[] }
    | { kind: "android"; testSource: string };
};
