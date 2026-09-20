/**
 * Deterministic Windows PowerShell 5.1 compatibility checks for sync-hermes.ps1.
 * This environment may not execute Windows PowerShell 5.1; these checks are
 * static/parser fixtures that catch the known PS5.1 failure modes:
 * - non-ASCII in source (UTF-8 misread without BOM breaks string terminators)
 * - PowerShell 7 `&&` / `||` statement separators outside strings
 * - unbalanced braces/quotes
 * - unsafe WSL -lc double-quoted bash with && visible to PS parser when strings break
 */
import fs from "node:fs";

export type Ps51CompatFinding = {
  code: string;
  message: string;
  line?: number;
};

export type Ps51CompatResult = {
  ok: boolean;
  findings: Ps51CompatFinding[];
  asciiOnly: boolean;
  requiresPs51: boolean;
  limitation: string;
};

function lineNo(src: string, index: number): number {
  return src.slice(0, index).split(/\r?\n/).length;
}

/** Strip PS single- and double-quoted strings + `#` comments for syntax scans. */
export function stripPsStringsAndComments(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "#") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "'") {
      out += " ";
      i++;
      while (i < src.length) {
        if (src[i] === "'" && src[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (src[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '"') {
      out += " ";
      i++;
      while (i < src.length) {
        if (src[i] === "`") {
          i += 2;
          continue;
        }
        if (src[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function assertBalancedBracesQuotes(src: string): Ps51CompatFinding[] {
  const findings: Ps51CompatFinding[] = [];
  let brace = 0;
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  while (i < src.length) {
    const ch = src[i];
    if (!inSingle && !inDouble && ch === "#") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (!inDouble && ch === "'") {
      if (inSingle && src[i + 1] === "'") {
        i += 2;
        continue;
      }
      inSingle = !inSingle;
      i++;
      continue;
    }
    if (!inSingle && ch === "`" && inDouble) {
      i += 2;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      i++;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === "{") brace++;
      if (ch === "}") {
        brace--;
        if (brace < 0) {
          findings.push({
            code: "UNBALANCED_BRACE",
            message: "Closing } without matching {",
            line: lineNo(src, i),
          });
          brace = 0;
        }
      }
    }
    i++;
  }
  if (inSingle) {
    findings.push({
      code: "UNTERMINATED_SINGLE_QUOTE",
      message: "Unterminated single-quoted string",
    });
  }
  if (inDouble) {
    findings.push({
      code: "UNTERMINATED_DOUBLE_QUOTE",
      message: "Unterminated double-quoted string",
    });
  }
  if (brace !== 0) {
    findings.push({
      code: "UNBALANCED_BRACE",
      message: `Unbalanced braces leftover=${brace}`,
    });
  }
  return findings;
}

export function checkWindowsPowerShell51Compat(
  src: string,
  opts?: { path?: string; role?: "sync-installer" | "bootstrapper" | "generic" },
): Ps51CompatResult {
  const findings: Ps51CompatFinding[] = [];
  const asciiOnly = [...src].every((c) => c.charCodeAt(0) <= 127);
  if (!asciiOnly) {
    for (let i = 0; i < src.length; i++) {
      const code = src.charCodeAt(i);
      if (code > 127) {
        findings.push({
          code: "NON_ASCII",
          message: `Non-ASCII U+${code.toString(16).toUpperCase()} (PS 5.1 without BOM can break string terminators)`,
          line: lineNo(src, i),
        });
      }
    }
  }

  const requiresPs51 = /^\s*#Requires\s+-Version\s+5\.1\b/m.test(src);
  if (!requiresPs51) {
    findings.push({
      code: "MISSING_REQUIRES_51",
      message: "Missing #Requires -Version 5.1",
    });
  }

  // PowerShell 7 statement separators outside strings/comments
  const stripped = stripPsStringsAndComments(src);
  const andOr = /(?<![\w$-])(?:&&|\|\|)(?![\w$-])/g;
  let m: RegExpExecArray | null;
  while ((m = andOr.exec(stripped)) !== null) {
    findings.push({
      code: "PS7_STATEMENT_SEPARATOR",
      message: `PowerShell 7-only '${m[0]}' outside strings (PS 5.1 parser rejects)`,
      line: lineNo(stripped, m.index),
    });
  }

  findings.push(...assertBalancedBracesQuotes(src));

  const wslDoubleAnd =
    /wsl[^\n]*bash\s+-lc\s+"[^"]*&&[^"]*"/gi;
  if (wslDoubleAnd.test(src)) {
    findings.push({
      code: "WSL_DOUBLE_QUOTED_AND",
      message:
        "wsl bash -lc uses double-quoted payload with &&; prefer single-quoted bash -lc with ';' for PS 5.1 safety",
    });
  }

  const role = opts?.role || "sync-installer";
  if (role === "sync-installer") {
    const hasSamePathGuard =
      src.includes("Control Center already in runtime location; copy skipped") ||
      src.includes("SAME_PATH_COPY_REFUSED") ||
      src.includes("DESKTOP_CANNOT_BE_CANONICAL_SOURCE") ||
      src.includes("Test-SameRickPath");
    if (!hasSamePathGuard) {
      findings.push({
        code: "MISSING_SAME_PATH_SKIP",
        message: "Same-path / destination-only guard missing",
      });
    }
    if (!src.includes("RICK_RUNTIME_SYNC_MANIFEST.json")) {
      findings.push({
        code: "MISSING_MANIFEST_WRITE",
        message: "Manifest write path missing",
      });
    }
    if (!/Keeping existing \.env \(keys untouched\)/.test(src)) {
      findings.push({
        code: "ENV_TOUCH_RISK",
        message: ".env keep semantics missing",
      });
    }
  }
  if (role === "bootstrapper") {
    if (!/git(?:\s+-c\s+\S+)*\s+archive/.test(src) && !src.includes("git archive")) {
      findings.push({
        code: "MISSING_GIT_ARCHIVE",
        message: "Bootstrapper must use git archive exact-commit export",
      });
    }
    if (!src.includes("origin/main")) {
      findings.push({
        code: "MISSING_ORIGIN_MAIN",
        message: "Bootstrapper must resolve origin/main",
      });
    }
    if (!/BLOCKED/.test(src)) {
      findings.push({
        code: "MISSING_FAIL_CLOSED_BLOCKED",
        message: "Fail-closed BLOCKED path missing",
      });
    }
  }

  return {
    ok: findings.length === 0,
    findings,
    asciiOnly,
    requiresPs51,
    limitation:
      "Cannot execute Windows PowerShell 5.1 in this Linux CI/agent; static parse/fixture checks only" +
      (opts?.path ? ` (${opts.path})` : ""),
  };
}

export function checkSyncHermesPs51File(
  filePath = "scripts/sync-hermes.ps1",
): Ps51CompatResult {
  const src = fs.readFileSync(filePath, "utf8");
  return checkWindowsPowerShell51Compat(src, { path: filePath });
}
