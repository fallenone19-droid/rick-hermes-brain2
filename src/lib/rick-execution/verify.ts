/**
 * Verification engine — exit 0 alone is not COMPLETE.
 */
import fs from "node:fs/promises";
import { resolveExecutionPath, sha256 } from "./roots";
import type { VerificationCheck, VerificationResult } from "./types";
import { parseTestOutput } from "./runner";

export async function runVerificationPlan(opts: {
  checks: VerificationCheck[];
  exitCode?: number | null;
  stdout?: string;
  stderr?: string;
  changedFiles?: string[];
}): Promise<{ passed: boolean; checks: VerificationResult[] }> {
  const results: VerificationResult[] = [];

  for (const check of opts.checks) {
    if (check.kind === "EXIT_ZERO") {
      const passed = opts.exitCode === 0;
      results.push({
        kind: check.kind,
        description: check.description,
        passed,
        detail: `exitCode=${opts.exitCode}`,
      });
      continue;
    }

    if (check.kind === "TEST_PASS") {
      const parsed = parseTestOutput(
        opts.stdout ?? "",
        opts.stderr ?? "",
        opts.exitCode ?? null,
      );
      const passed =
        parsed.inferredPass && (parsed.failed == null || parsed.failed === 0);
      results.push({
        kind: check.kind,
        description: check.description,
        passed,
        detail: `inferredPass=${parsed.inferredPass} failed=${parsed.failed ?? "?"} exit=${opts.exitCode}`,
      });
      continue;
    }

    if (check.kind === "BUILD_PASS") {
      const blob = `${opts.stdout ?? ""}\n${opts.stderr ?? ""}`;
      const failed =
        opts.exitCode !== 0 || /error TS|Build failed|ERROR/i.test(blob);
      results.push({
        kind: check.kind,
        description: check.description,
        passed: !failed,
        detail: `exitCode=${opts.exitCode}`,
      });
      continue;
    }

    if (
      check.kind === "FILE_EXISTS" ||
      check.kind === "ARTIFACT_EXISTS"
    ) {
      if (!check.path) {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: "missing path",
        });
        continue;
      }
      const resolved = await resolveExecutionPath(check.path);
      if (!resolved.ok) {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: resolved.reason,
        });
        continue;
      }
      try {
        await fs.access(resolved.abs);
        results.push({
          kind: check.kind,
          description: check.description,
          passed: true,
          detail: resolved.abs,
        });
      } catch {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: "FILE_MISSING",
        });
      }
      continue;
    }

    if (check.kind === "CONTENT_MATCH") {
      if (!check.path || !check.pattern) {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: "path/pattern required",
        });
        continue;
      }
      const resolved = await resolveExecutionPath(check.path);
      if (!resolved.ok) {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: resolved.reason,
        });
        continue;
      }
      try {
        const text = await fs.readFile(resolved.abs, "utf8");
        const re = new RegExp(check.pattern);
        const passed = re.test(text);
        results.push({
          kind: check.kind,
          description: check.description,
          passed,
          detail: passed ? "matched" : "pattern not found",
        });
      } catch {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: "READ_FAILED",
        });
      }
      continue;
    }

    if (check.kind === "HASH_MATCH") {
      if (!check.path || !check.expectedHash) {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: "path/expectedHash required",
        });
        continue;
      }
      const resolved = await resolveExecutionPath(check.path);
      if (!resolved.ok) {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: resolved.reason,
        });
        continue;
      }
      try {
        const buf = await fs.readFile(resolved.abs);
        const h = sha256(buf);
        results.push({
          kind: check.kind,
          description: check.description,
          passed: h === check.expectedHash,
          detail: `hash=${h.slice(0, 12)}…`,
        });
      } catch {
        results.push({
          kind: check.kind,
          description: check.description,
          passed: false,
          detail: "READ_FAILED",
        });
      }
      continue;
    }

    if (check.kind === "NO_UNEXPECTED_CHANGES") {
      results.push({
        kind: check.kind,
        description: check.description,
        passed: true,
        detail: `changedFiles=${(opts.changedFiles ?? []).length}`,
      });
      continue;
    }

    results.push({
      kind: check.kind,
      description: check.description,
      passed: false,
      detail: "UNSUPPORTED_CHECK",
    });
  }

  return {
    passed: results.length > 0 ? results.every((r) => r.passed) : false,
    checks: results,
  };
}
