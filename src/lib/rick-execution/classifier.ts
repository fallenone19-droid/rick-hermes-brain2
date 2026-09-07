/**
 * Command classifier — risk classes for local execution.
 * Prefer executable+args; flag shell metacharacters.
 */
import type { CommandRiskClass } from "./types";

const SHELL_META_CMD_RE = /[;&|`$]|\$\(/;
/** Redirection / chaining in args — allow `=>` inside script source */
const SHELL_META_ARG_RE = /(^|[^\=])>(?:>|=)?|;\s*|\|\||&&|`|\$\(/;

const DESTRUCTIVE_RE =
  /\brm\s+(-[a-zA-Z]*f[a-zA-Z]*\s+)?\/|\brm\s+-rf\b|\bmkfs\b|\bdd\s+if=|\bshutdown\b|\breboot\b|\bkill\s+-9\b|\bkillall\b/i;

const PRIVILEGE_RE = /\bsudo\b|\bdoas\b|\bchmod\s+-R\b|\bchown\s+-R\b|\bsetuid\b/i;

const NETWORK_RE =
  /\bcurl\b|\bwget\b|\bnc\b|\bncat\b|\bnetcat\b|\bssh\b|\bscp\b|\bsftp\b|\btelnet\b|\bftp\b/i;

const PACKAGE_RE =
  /\bnpm\s+i(nstall)?\b|\bpnpm\s+i(nstall)?\b|\byarn\s+add\b|\bpip3?\s+install\b|\bapt(-get)?\s+install\b|\bbrew\s+install\b/i;

const GIT_REMOTE_RE =
  /\bgit\s+push\b|\bgit\s+push\s+--force\b|\bgit\s+remote\s+set-url\b|\bgit\s+filter-branch\b/i;

const GIT_INSPECT_RE =
  /\bgit\s+(status|diff|log|show|branch|rev-parse|remote\s+-v)\b/i;

const SAFE_NPM_RE =
  /\bnpm\s+(test|run\s+(test|build|lint|format|smoke:[^\s]+|audit:[^\s]+)|ci\b)/i;

const SAFE_BINARIES = new Set([
  "node",
  "nodejs",
  "python3",
  "python",
  "npm",
  "npx",
  "tsc",
  "git",
  "ls",
  "cat",
  "head",
  "tail",
  "wc",
  "echo",
  "true",
  "false",
  "test",
  "mkdir",
  "cp",
  "mv",
  "touch",
  "sleep",
  "sha256sum",
  "md5sum",
  "diff",
  "find",
  "grep",
  "rg",
]);

export type ClassifyResult = {
  risk: CommandRiskClass;
  allowed: boolean;
  reason: string;
  requiresApproval: boolean;
};

export function classifyCommand(
  command: string,
  args: string[] = [],
): ClassifyResult {
  const joined = [command, ...args].join(" ");
  const argv0 = pathBasename(command);

  if (SHELL_META_CMD_RE.test(command) || args.some((a) => SHELL_META_ARG_RE.test(a))) {
    return {
      risk: "SHELL_META",
      allowed: false,
      reason: "Shell metacharacters blocked — use executable + args",
      requiresApproval: false,
    };
  }

  if (PRIVILEGE_RE.test(joined)) {
    return {
      risk: "PRIVILEGE",
      allowed: false,
      reason: "Privilege escalation blocked",
      requiresApproval: false,
    };
  }

  if (DESTRUCTIVE_RE.test(joined)) {
    return {
      risk: "DESTRUCTIVE",
      allowed: false,
      reason: "Destructive command blocked",
      requiresApproval: false,
    };
  }

  if (GIT_REMOTE_RE.test(joined) || (argv0 === "git" && args[0] === "push")) {
    return {
      risk: "GIT_MUTATE_REMOTE",
      allowed: false,
      reason: "git push / remote history rewrite not allowed in Stage 1",
      requiresApproval: true,
    };
  }

  if (NETWORK_RE.test(joined) || NETWORK_RE.test(argv0)) {
    return {
      risk: "NETWORK",
      allowed: false,
      reason: "Outbound network commands blocked — use existing research providers",
      requiresApproval: false,
    };
  }

  if (PACKAGE_RE.test(joined)) {
    return {
      risk: "PACKAGE_INSTALL",
      allowed: false,
      reason:
        "Package install classified separately — not allowed as ordinary Stage 1 execution",
      requiresApproval: true,
    };
  }

  // Consequential business actions masquerading as commands
  if (/\b(stripe|paypal|ads?_?spend|publish|deploy\s+prod)/i.test(joined)) {
    return {
      risk: "UNKNOWN_RISK",
      allowed: false,
      reason: "Consequential business action — APPROVAL_REQUIRED / DENIED",
      requiresApproval: true,
    };
  }

  if (GIT_INSPECT_RE.test(joined) || (argv0 === "git" && ["status", "diff", "log", "show", "branch"].includes(args[0] ?? ""))) {
    return {
      risk: "GIT_INSPECT",
      allowed: true,
      reason: "Safe git inspect",
      requiresApproval: false,
    };
  }

  if (SAFE_NPM_RE.test(joined) || (argv0 === "npm" && ["test", "run"].includes(args[0] ?? ""))) {
    // npm run deploy / publish still blocked
    if (/\b(publish|deploy)\b/i.test(joined)) {
      return {
        risk: "UNKNOWN_RISK",
        allowed: false,
        reason: "npm publish/deploy blocked",
        requiresApproval: true,
      };
    }
    return {
      risk: "SAFE_LOCAL",
      allowed: true,
      reason: "Allowed local npm/script",
      requiresApproval: false,
    };
  }

  if (SAFE_BINARIES.has(argv0)) {
    return {
      risk: "SAFE_LOCAL",
      allowed: true,
      reason: `Allowed binary: ${argv0}`,
      requiresApproval: false,
    };
  }

  // Absolute path to node/python under /usr/bin
  if (/^\/usr\/bin\/(node|python3?|npm|git)$/.test(command)) {
    return {
      risk: "SAFE_LOCAL",
      allowed: true,
      reason: "Allowed system binary path",
      requiresApproval: false,
    };
  }

  return {
    risk: "UNKNOWN_RISK",
    allowed: false,
    reason: `Unknown/unclassified command: ${argv0}`,
    requiresApproval: true,
  };
}

function pathBasename(cmd: string): string {
  const parts = cmd.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || cmd;
}
